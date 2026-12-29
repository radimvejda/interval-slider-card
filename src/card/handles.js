import { INSET } from '../constants.js';
import { CONTROLS, domainOf, entityRange } from '../ha/entities.js';
import { asText, clamp, el, flag, ordered } from '../utils.js';

/** Lišta posuvníku a úchyty startu a cíle: vykreslení, ovládání a odeslání hodnoty entitě. */
export class Handles {
  constructor(card) {
    this.card = card;
    this.thinHeight = 0; // tloušťka úzkého posuvníku, 0 = široký
    this.reset();
  }

  /** Zapomene rozpracované změny; nová konfigurace může mít jiné entity. */
  reset() {
    this.drag = null; // { key, value, … } po dobu posouvání úchytu
    this.pending = { start: null, target: null }; // odeslané hodnoty, které entita ještě nepotvrdila
    this.timers = {};
  }

  /** Karta zmizela ze stránky: na potvrzení odeslaných hodnot už se nečeká. */
  release() {
    Object.values(this.timers).forEach(clearTimeout);
    this.pending = { start: null, target: null };
  }

  /** Vytvoří lištu a úchyty; každý úchyt jde vypnout přes show_handle. */
  build(stage, shield) {
    this.inset = this.thinHeight ? 0 : 8; // úchyt širokého slideru je zanořený do vyplněné části
    this.bar = shield(el('div', 'bar', stage), () => this.movable().length > 0);
    this.bar.addEventListener('click', (e) => this.tapBar(e));
    const track = el('div', 'track', this.bar);
    this.targetPart = el('div', 'seg tgt', track);
    this.currentPart = el('div', 'seg cur', track);
    this.enabled = {};
    this.thumbs = {};
    ['start', 'target'].forEach((key) => {
      this.enabled[key] = flag(this.card.config[key].show_handle, undefined, true);
      const thumb = shield(el('button', `thumb ${key}`, stage));
      thumb.setAttribute('role', 'slider');
      this.thumbs[key] = thumb;
      this.bind(key, thumb);
    });
  }

  /** Entita a služba, kterou ovládá úchyt bodu (start nebo target). */
  info(key) {
    const src = this.card.sources[key];
    const entity = src?.entity;
    if (!entity) return null;
    const map = CONTROLS[domainOf(entity)];
    return map ? { entity, service: map[0], key: map[1], attribute: map[2] } : null;
  }

  /** Rozsah, krok a zaokrouhlení pro úchyt bodu. */
  control(key, v) {
    const info = this.info(key);
    const a = (info && this.card.hass.states[info.entity]?.attributes) || {};
    const fan = !!info && domainOf(info.entity) === 'fan';
    const step =
      Math.abs(
        Number(
          fan ? a.percentage_step : this.card.config.step || a.step || a.target_temp_step || a.target_humidity_step,
        ),
      ) || 1;
    const { min: eMin, max: eMax } = info ? entityRange(info.entity, a) : { min: null, max: null };
    let lo = Math.max(v.min, eMin ?? v.min);
    let hi = Math.min(v.max, eMax ?? v.max);
    const base = eMin ?? v.min;
    const decimals = (String(step).split('.')[1] || '').length;
    // stupně ventilátoru bývají zlomky (100 / 3), HA z nich ukládá celou část
    const whole = fan ? 0.999 : 0;
    const snap = (x, fn = Math.round) => {
      const value = base + fn((x + (fn === Math.floor ? whole : 0) - base) / step) * step;
      return fan ? Math.floor(value + 1e-6) : Number(value.toFixed(decimals));
    };
    const [first, last] = [lo, hi];
    const limit = this.card.config[key].current_limit;
    if (v.current !== null) {
      if (limit === 'min') lo = Math.max(lo, snap(v.current - 1e-9, Math.ceil));
      if (limit === 'max') hi = Math.min(hi, snap(v.current + 1e-9, Math.floor));
    }
    // start nejde za cíl a cíl pod start, ani když to dovoluje current_limit; oba zůstávají v mezích své entity
    if (key === 'start' && v.target !== null) hi = Math.max(first, Math.min(hi, snap(v.target + 1e-9, Math.floor)));
    if (key === 'target' && v.start !== null) {
      lo = Math.min(last, Math.max(lo, snap(v.start - 1e-9, Math.ceil)));
      hi = Math.max(hi, lo);
    }
    return { info, range: { lo: Math.min(lo, hi), hi, step, snap } };
  }

  /** Výška karty, vyplnění lišty a úchyty. */
  draw(ctx, plan) {
    const { barHeight, toX, toPart } = ctx;
    const v = this.card.values;
    const barTop = plan.above.extent;
    this.card.stage.style.height = `${barTop + barHeight + plan.below.extent}px`;
    this.bar.style.top = `${barTop}px`;

    // vyplněná část: start (nebo min) → current, světlejší current → target; vše před startem a za cílem je podklad
    const [low, tgt] = ordered(v);
    const s = low ?? v.min;
    const cur = v.current;
    const solid = Math.max(s, cur !== null ? (tgt !== null ? Math.min(cur, tgt) : cur) : (tgt ?? s));
    const light = Math.max(solid, tgt !== null && cur !== null ? Math.max(cur, tgt) : solid);
    Object.assign(this.currentPart.style, {
      left: `${toPart(s) * 100}%`,
      width: `${(toPart(solid) - toPart(s)) * 100}%`,
    });
    Object.assign(this.targetPart.style, {
      left: `${toPart(s) * 100}%`,
      width: `${(toPart(light) - toPart(s)) * 100}%`,
    });

    const handle = this.thinHeight ? 3 * this.thinHeight : barHeight / 2;
    const h = Math.max(barHeight + 16, 36, handle + 16);
    const place = (key, x) => {
      const th = this.thumbs[key];
      const { info, range } = this.controls[key];
      const value = v[key];
      const on = value !== null && this.enabled[key] && info && this.card.hasBound[key];
      th.style.display = on ? '' : 'none';
      th.disabled = !(v.max > v.min); // při neplatném rozsahu se nic neodesílá
      if (!on) return;
      Object.assign(th.style, { left: `${x}px`, top: `${barTop + barHeight / 2 - h / 2}px`, height: `${h}px` });
      th.setAttribute(
        'aria-label',
        asText(this.card.templates.value(this.card.config[key].label)) || this.card.texts[`${key}_value`],
      );
      th.setAttribute('aria-valuemin', range.lo);
      th.setAttribute('aria-valuemax', range.hi);
      th.setAttribute('aria-valuenow', value);
      th.setAttribute('aria-valuetext', this.card.format.point(key, value));
    };
    // úchyty jsou zanořené do vyplněné části: na jejím levém kraji doprava, na pravém doleva
    const left = (value) => Math.min(toX(value ?? v.min) + this.inset, ctx.width - INSET - this.inset);
    const right = (value) => Math.max(toX(value ?? v.min) - this.inset, INSET + this.inset);
    const reversed = low !== v.start;
    place('target', (reversed ? left : right)(v.target));
    place('start', (reversed ? right : left)(v.start));
    this.bar.style.cursor = this.movable().length ? 'pointer' : '';
  }

  /** Úchyty, kterými jde právě hýbat. */
  movable() {
    return ['start', 'target'].filter((k) => this.thumbs[k].style.display !== 'none' && !this.thumbs[k].disabled);
  }

  /** Klepnutí na lištu přesune nejbližší ovladatelný úchyt, v mezích jeho omezení. */
  tapBar(e) {
    const keys = this.movable();
    if (!keys.length) return;
    const rect = this.card.stage.getBoundingClientRect();
    const scale = rect.width / this.card.stage.clientWidth || 1;
    const x = (e.clientX - rect.left) / scale;
    const { min, max } = this.card.values;
    const wanted = min + ((x - INSET) / (this.card.labels.width - 2 * INSET)) * (max - min);
    const off = (k) => Math.abs(this.card.values[k] - wanted);
    // stejně daleko (start = cíl): vpravo od nich se posune cíl, vlevo start
    const key = keys.reduce((a, b) => (off(b) < off(a) || (off(b) === off(a) && wanted > this.card.values[b]) ? b : a));
    const { lo, hi, snap } = this.controls[key].range;
    this.commit(key, clamp(snap(wanted), lo, hi));
  }

  /** Vodorovný střed úchytu na obrazovce. */
  thumbX(key) {
    const r = this.thumbs[key].getBoundingClientRect();
    return r.left + r.width / 2;
  }

  /** Úchyt, který stisk chytí: ten se středem nejblíž prstu; null = kryjí se a rozhodne až směr tažení. */
  pick(own, x) {
    if (this.movable().length < 2) return own;
    const [low, high] = ordered(this.card.values);
    const [s, t] = [this.thumbX('start'), this.thumbX('target')];
    if (low === high || Math.abs(s - t) <= 1) return null;
    return Math.abs(x - s) < Math.abs(x - t) ? 'start' : 'target';
  }

  /** Posouvání úchytu ukazatelem a klávesami. */
  bind(own, t) {
    const grab = (key, x) => {
      this.grabOffset = x - this.thumbX(key);
      this.drag = { key, value: this.card.values[key] };
    };
    const move = (e) => {
      const { key } = this.drag;
      // úchyt startu je zanořený vpravo od hrany vyplnění, úchyt cíle vlevo
      const sign = key === 'start' ? -1 : 1;
      const rect = this.card.stage.getBoundingClientRect();
      const { min, max } = this.card.values;
      // rect může být zmenšený transformací (dialog, editor)
      const scale = rect.width / this.card.stage.clientWidth || 1;
      const x = (e.clientX - this.grabOffset - rect.left) / scale + sign * this.inset;
      const p = (x - INSET) / (this.card.labels.width - 2 * INSET);
      const { lo, hi, snap } = this.controls[key].range;
      const value = clamp(snap(min + p * (max - min)), lo, hi);
      this.drag = { key, value, moved: true };
      this.card.values[key] = value;
      this.card.labels.update();
    };
    t.addEventListener('pointerdown', (e) => {
      t.setPointerCapture(e.pointerId);
      const key = this.pick(own, e.clientX);
      if (key) grab(key, e.clientX);
      else this.drag = { key: null };
      this.drag.x = e.clientX;
    });
    t.addEventListener('pointermove', (e) => {
      if (!this.drag || !t.hasPointerCapture(e.pointerId)) return;
      if (!this.drag.moved) {
        // jako v HA: úchyt se pohne až po 10 px do strany, svislý tah posouvá stránku
        const { key, x } = this.drag;
        if (Math.abs(e.clientX - x) < 10) return;
        if (!key) grab(e.clientX < x ? 'start' : 'target', x);
      }
      move(e);
    });
    t.addEventListener('pointerup', () => {
      const drag = this.drag;
      this.drag = null;
      if (!drag?.key) return;
      // šipky na klávesnici pak ovládají úchyt, který se opravdu posunul
      if (drag.key !== own) this.thumbs[drag.key].focus({ preventScroll: true });
      if (!drag.moved) return this.card.update();
      // druhý bod se mohl během tažení změnit, meze se berou z posledních stavů
      this.card.update();
      const { lo, hi } = this.controls[drag.key].range;
      this.commit(drag.key, clamp(drag.value, lo, hi));
    });
    t.addEventListener('pointercancel', () => {
      this.drag = null;
      this.card.update();
    });
    // jako slider v HA: klávesy hodnotu jen posouvají, odešle se až po puštění klávesy
    const pressed = (e) => {
      const { lo, hi, step } = this.controls[own].range;
      const now = this.card.values[own];
      const page = Math.max(step, (this.card.values.max - this.card.values.min) / 10);
      return {
        ArrowLeft: now - step,
        ArrowDown: now - step,
        ArrowRight: now + step,
        ArrowUp: now + step,
        PageDown: now - page,
        PageUp: now + page,
        Home: lo,
        End: hi,
      }[e.key];
    };
    const release = () => {
      if (!this.drag?.keys || this.drag.key !== own) return;
      const { value } = this.drag;
      this.drag = null;
      this.card.update();
      const { lo, hi } = this.controls[own].range;
      this.commit(own, clamp(value, lo, hi));
    };
    t.addEventListener('keydown', (e) => {
      const next = pressed(e);
      if (next === undefined || (this.drag && !this.drag.keys)) return;
      e.preventDefault();
      const { lo, hi, snap } = this.controls[own].range;
      const value = clamp(snap(next), lo, hi);
      this.drag = { key: own, value, keys: true };
      this.card.values[own] = value;
      this.card.labels.update();
    });
    t.addEventListener('keyup', (e) => {
      if (pressed(e) !== undefined) release();
    });
    t.addEventListener('blur', release);
  }

  /** Odešle hodnotu entitě bodu. */
  commit(key, value) {
    const { entity, service, key: field } = this.controls[key].info;
    const st = this.card.hass.states[entity];
    const actual = this.card.read(this.card.sources[key]);
    clearTimeout(this.timers[key]);
    if (!st || value === actual) {
      this.pending[key] = null;
      return this.card.update();
    }
    // drží zvolenou hodnotu, než ji entita potvrdí
    this.pending[key] = value;
    const revert = () => {
      this.pending[key] = null;
      this.card.update();
    };
    this.timers[key] = setTimeout(revert, 10000);
    const [domain, name] = service.split('.');
    this.card.hass.callService(domain, name, { entity_id: entity, [field]: value }).catch(revert);
    this.card.update();
  }
}
