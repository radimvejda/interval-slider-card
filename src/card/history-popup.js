import { GRAPH } from '../graph/columns.js';
import { mergeHistory, recordAt } from '../graph/time.js';
import { hasAction } from '../ha/elements.js';
import { isPast, pastEntity, pastTemplate, renderOnce, templateIds } from '../history/templates.js';
import { hasContent, overlaps } from '../layout/geometry.js';
import { VARIANTS, findLayout } from '../layout/search.js';
import { SVG, asText, clamp, el, flag, isNum, isTemplate } from '../utils.js';
import { formatMoment } from './moment.js';

/** Okamžik, ke kterému patří popisky sloupce. */
const middle = (column) => (column.from + column.to) / 2;

/** Hodnoty z historie: co platilo v době, na kterou se v grafu ukazuje. */
export class HistoryPopup {
  constructor(card) {
    this.card = card;
    this.view = null; // prvky a popisky; null = hodnoty z historie jsou vypnuté
    this.x = null; // místo v grafu, pro které se hodnoty ukazují
    this.graphTapped = false; // poslední klepnutí patřilo grafu, ne kartě
  }

  /** Hodnoty z historie se právě ukazují. */
  get isOpen() {
    return !!this.view && this.x !== null;
  }

  /** Popisky pro hodnoty z historie: aktuální bod a podle nastavení intervaly, které u něj začínají nebo končí. */
  build(spans, pointBlock, spanBlock) {
    const box = el('div', 'past', this.card.stage);
    box.inert = true;
    const svg = box.appendChild(document.createElementNS(SVG, 'svg'));
    const when = el('div', 'when', box);
    const live = this.card.points.find((p) => p.key === 'current');
    const blocks = live?.show ? [{ ...pointBlock('current', box), live }] : [];
    if (flag(this.card.config.graph.history_intervals, undefined, false)) {
      spans.forEach((i, n) => {
        if ((i.from === 'current') !== (i.to === 'current'))
          blocks.push({ ...spanBlock(i, box), live: this.card.intervals[n] });
      });
    }
    this.view = { box, svg, when, blocks };
    this.x = null;

    // myš ukazuje hodnoty hned, prst až po klepnutí nebo tažení do strany, aby se dala posouvat stránka
    let touch = null;
    this.card.stage.addEventListener('pointerdown', (e) => {
      touch = null;
      if (e.pointerType !== 'touch') return;
      const x = e.target.closest('button') ? null : this.graphX(e);
      if (x === null) return this.hide();
      touch = { id: e.pointerId, x: e.clientX, since: e.timeStamp };
      this.graphTapped = true;
    });
    this.card.stage.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return this.show(this.card.handles.drag ? null : this.graphX(e));
      if (touch?.id !== e.pointerId || (!touch.moved && Math.abs(e.clientX - touch.x) < 10)) return;
      touch.moved = true;
      this.show(this.stageX(e));
    });
    this.card.stage.addEventListener('pointerup', (e) => {
      if (touch?.id !== e.pointerId) return;
      const held = e.timeStamp - touch.since >= 500 && hasAction(this.card.config.hold_action);
      if (!touch.moved && !held) this.show(this.stageX(e));
      touch = null;
    });
    this.card.stage.addEventListener('pointercancel', () => {
      touch = null;
    });
    // prohlížeč klepnutí poblíž ovládacího prvku připíše jemu, klepnutí do grafu ale nesmí posunout úchyt ani spustit akci popisku
    this.card.stage.addEventListener(
      'click',
      (e) => {
        if (this.graphTapped) e.stopPropagation();
      },
      true,
    );
    this.card.stage.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.hide();
    });
  }

  /** Vodorovná poloha ukazatele v kartě; karta může být zmenšená transformací (dialog, editor). */
  stageX(e) {
    const rect = this.card.stage.getBoundingClientRect();
    return (e.clientX - rect.left) / (rect.width / this.card.stage.clientWidth || 1);
  }

  /** Totéž, ale null mimo graf. */
  graphX(e) {
    const inside = Object.values(this.hits).some((hit) => {
      const r = hit.getBoundingClientRect();
      return r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    return inside ? this.stageX(e) : null;
  }

  /** Plochy, ve kterých graf reaguje na ukazatel. */
  placeHits() {
    const { graph, size, plan, ctx } = this.drawn;
    Object.entries(this.hits).forEach(([side, hit]) => {
      const height = graph?.[side] ? GRAPH.ZERO + graph[side] * size : 0;
      Object.assign(hit.style, {
        display: height ? '' : 'none',
        left: `${graph?.left}px`,
        width: `${graph?.right - graph?.left}px`,
        height: `${height}px`,
        top: `${side === 'above' ? plan.above.extent - height : plan.above.extent + ctx.barHeight}px`,
      });
    });
  }

  /** Skryje hodnoty z historie. */
  hide() {
    if (!this.isOpen) return;
    this.x = null;
    this.view.column = null;
    clearTimeout(this.view.timer);
    this.card.stage.classList.remove('history');
    this.card.cardNode.classList.remove('outgrown');
    document.removeEventListener('pointerdown', this.view.outside);
  }

  /** Zahodí načtenou historii entit z popisků; při dalším zobrazení se načte znovu. */
  reset() {
    this.unsubscribe?.forEach((off) => off());
    this.unsubscribe = null;
    this.records = new Map();
    this.results = new Map();
    this.templates = new Map();
  }

  /** Historie entit z popisků se načte až při prvním zobrazení, od začátku historie grafu. */
  load() {
    if (this.unsubscribe) return;
    const plain = new Set();
    const full = new Set(); // entity, u kterých jsou potřeba i atributy
    const { current } = this.card.sources;
    if (current?.entity) (current.attribute ? full : plain).add(current.entity);
    this.view.blocks
      .flatMap((b) => b.rows)
      .forEach(({ cfg }) => {
        if (isTemplate(cfg.value))
          this.template(cfg.value).ids.forEach((id) => (/attr|last_/.test(cfg.value) ? full : plain).add(id));
        else if (cfg.entity) (cfg.attribute ? full : plain).add(cfg.entity);
      });
    // co už je načtené pro graf, se nenačítá znovu
    const drawn = this.card.history.sources().map((s) => s.entity);
    const load = (ids, attributes) => {
      if (!ids.length) return null;
      ids.forEach((id) => this.records.set(id, null));
      return this.card.history.stream(
        ids,
        attributes,
        () => this.card.history.since,
        (records) => {
          ids.forEach((id) =>
            this.records.set(id, mergeHistory(this.records.get(id) || [], records(id), this.card.history.since)),
          );
          if (this.isOpen) this.card.queueUpdate();
        },
        () => {
          ids.forEach((id) => this.records.set(id, []));
          this.card.queueUpdate();
        },
      );
    };
    this.unsubscribe = [
      load(
        [...plain].filter((id) => !full.has(id) && !drawn.includes(id)),
        false,
      ),
      load([...full], true),
    ].filter(Boolean);
  }

  /** Šablona připravená pro zpětný výpočet a entity, které k němu potřebuje. */
  template(template) {
    if (!this.templates.has(template)) this.templates.set(template, pastTemplate(template));
    const ready = this.templates.get(template);
    return {
      ...ready,
      ids: ready.missing.length
        ? []
        : templateIds(this.card.hass, template, this.card.templates.results.get(template)?.entities),
    };
  }

  /** Záznam entity v čase t; undefined = není, null = historie se teprve načítá. */
  recordAt(id, t) {
    const drawn = this.card.history.sources().findIndex((s) => s.entity === id);
    const list = this.records.has(id) ? this.records.get(id) : drawn < 0 ? [] : this.card.history.data?.lists[drawn];
    return list ? recordAt(list, t) : null;
  }

  /**
   * Výsledek šablony v čase t: HA ji spočítá s hodnotami z historie. Když přitom sáhne i na současný stav nebo čas,
   * výsledek do té chvíle nepatří a zahodí se. undefined = nejde spočítat, null = teprve se počítá.
   */
  result(template, t) {
    const { text, missing, relative, ids } = this.template(template);
    if (missing.length) return undefined;
    const now = Math.round(t);
    const key = `${now} ${template}`;
    if (this.results.has(key)) return this.results.get(key);
    const records = ids.map((id) => [id, this.recordAt(id, t)]);
    if (records.some(([, record]) => record === null)) return null;
    // entita, u které není známá doba poslední změny, se šabloně, která ji čte, nepředá
    const known = records.filter(([, record]) => record && (record.changed || !/last_/.test(template)));
    this.view.wanted.push([
      key,
      text,
      relative,
      {
        now,
        entities: Object.fromEntries(known.map(([id, record]) => [id, pastEntity(this.card.hass, id, record)])),
      },
    ]);
    return null;
  }

  async render(key, text, relative, past) {
    const results = this.results;
    if (results.has(key)) return;
    results.set(key, null);
    const msg = await renderOnce(this.card.hass, text, past);
    results.set(key, isPast(msg, relative) ? msg.result : undefined);
    if (results === this.results && this.isOpen) this.show(this.x, true);
  }

  /** Text řádku v čase t: „–“ = hodnota z té doby není známá, „…“ = teprve se načítá. */
  format(cfg, t, column) {
    const { primary, entity, attribute } = cfg;
    const [none, loading] = ['–', '…'];
    const src = primary && this.card.sources[primary];
    const template = src?.template || (isTemplate(cfg.value) && cfg.value);
    if (template) {
      const value = this.result(template, t);
      if (value === undefined) return none;
      if (value === null) return loading;
      if (!src?.template) return asText(value);
      return isNum(value) ? this.card.format.point(primary, Number(value)) : none;
    }
    if (!entity) return this.card.format.row(cfg);
    const st = this.card.hass.states[entity];
    if (!st) return none;
    const text = (state) =>
      this.card.hass.formatEntityState?.(st, state) ?? `${state} ${st.attributes.unit_of_measurement || ''}`;
    if (!primary && !attribute && entity === this.card.config.graph.intensity) {
      // průměr sloupce, aby odpovídal jeho výšce
      const digits = st.state.split('.')[1]?.length || 0;
      const parts = [column.above, -column.below]
        .filter((part) => part)
        .map((part) => text((part * this.drawn.graph.max).toFixed(digits)));
      return parts.join(' / ') || text('0');
    }
    const record = this.recordAt(entity, t);
    if (record === null) return loading;
    const name = src ? src.attribute : attribute;
    const value = name ? record?.a?.[name] : record?.s;
    if (value === undefined || value === null) return none;
    if (src && isNum(value)) return this.card.format.point(primary, Number(value));
    return name ? (this.card.hass.formatEntityAttributeValue?.(st, name, value) ?? String(value)) : text(value);
  }

  /** Ukáže hodnoty z doby, kterou zobrazuje sloupec grafu v místě x; null = skryje je. */
  show(x, redraw = false) {
    const { view, card } = this;
    const { graph, ctx, plan } = this.drawn || {};
    const columns = x === null ? [] : graph?.columns.filter((c) => c.to !== undefined) || [];
    if (!columns.length) return this.hide();
    const off = (c) => Math.abs((c.left + c.right) / 2 - x);
    const column = columns.reduce((a, b) => (off(b) < off(a) ? b : a));
    const opened = this.x === null;
    this.x = x;
    if (!redraw && view.column === column) return;
    view.column = column;
    if (opened) this.open();
    this.load();

    view.wanted = [];
    const live = [plan.above, plan.below].flatMap(({ lanes }) => lanes.flat());
    const shown = this.collect(column, live, opened);
    const found = this.arrange(column, shown, opened);
    view.variant = found.variant;
    found.hidden.forEach((b) => {
      b.node.style.display = 'none';
    });
    const visible = shown.filter((b) => !found.hidden.has(b));

    card.labels.widen(found.ctx, found.plan);
    const barTop = plan.above.extent;
    card.drawing.labels(found.ctx, found.plan, this.drawn.size, barTop, view.svg);
    this.markColumn(column);
    const height = barTop + ctx.barHeight + plan.below.extent;
    card.cardNode.classList.toggle(
      'outgrown',
      visible.some((b) => b.top < 0 || b.top + b.height > height),
    );
    this.coverLive(live, visible);

    // při rychlém přejíždění se šablony nepočítají pro každý sloupec
    clearTimeout(view.timer);
    const { wanted } = view;
    if (wanted.length) view.timer = setTimeout(() => wanted.forEach((args) => this.render(...args)), 100);
  }

  /** Zbytek karty zprůhlední a klepnutí mimo ni hodnoty skryje. */
  open() {
    this.card.stage.classList.add('history');
    [this.view.variant] = VARIANTS;
    this.view.outside = (e) => {
      if (!e.composedPath().includes(this.card.stage)) this.hide();
    };
    document.addEventListener('pointerdown', this.view.outside);
  }

  /** Vyplní a změří popisky, které se pro sloupec ukážou; aktuální hodnota je přitom v místě sloupce. */
  collect(column, live, opened) {
    const { toX } = this.drawn.ctx;
    const { values, graphMode, sources, labels, hass } = this.card;
    const x = (column.left + column.right) / 2;
    const t = middle(column);
    const current = graphMode.axis === 'time' && sources.current?.entity && this.currentAt(t);
    const shown = this.view.blocks.filter((b) => {
      b.node.style.display = 'none';
      if (opened) b.side = b.live.side;
      if (b.kind === 'point') {
        b.x1 = x;
        b.x2 = x;
        return live.includes(b.live);
      }
      const other = values[b.from === 'current' ? b.to : b.from];
      if (other === null || !hasContent(b) || b.live.dropped) return false;
      [b.x1, b.x2] = [x, toX(other)].sort((p, q) => p - q);
      // interval, který měl tehdy nulovou šířku, se neukazuje
      return !(typeof current === 'number' && Math.abs(toX(current) - toX(other)) < 0.5);
    });
    const stateAt = (id) => {
      const record = this.recordAt(id, t);
      const st = hass.states[id];
      return st && record ? { ...st, state: record.s, attributes: { ...st.attributes, ...record.a } } : st;
    };
    shown.forEach((b) => {
      labels.fill(b, (cfg) => this.format(cfg, t, column), stateAt);
      b.anchor = (b.x1 + b.x2) / 2;
    });
    labels.measure(shown);
    shown.forEach((b) => {
      b.fits = b.width + 8 <= b.x2 - b.x1;
    });
    return shown;
  }

  /** Rozmístí popisky z historie podle stejných pravidel jako popisky karty, na místo, které má karta teď. */
  arrange(column, shown, opened) {
    const { graph, ctx, plan, size } = this.drawn;
    const { overlap } = this.card;
    const points = shown.filter((b) => b.kind === 'point');
    const spans = shown.filter((b) => b.kind === 'span').sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));
    // popisky se vejdou spíš, když neuhýbají celému grafu, ale jen zvýrazněnému sloupci nebo ničemu
    const ways = [
      [graph.columns, overlap],
      [[column], 'tips'],
      [[], 'full'],
    ].slice(overlap === 'full' ? 1 : 0);
    const flips = [...points, ...spans]
      .filter((b) => b.position === 'auto')
      .map((b) => (b.side && b.side !== b.defaultSide ? 1 : 0));
    const layout = ([columns, over], keep) => {
      const next = { ...ctx, graph: { graph: { ...graph, columns }, overlap: over, sizes: [size], cap: size } };
      const cache = { flips, variant: this.view.variant };
      return {
        ...findLayout(next, points, spans, { cache, key: '', keep, room: plan }),
        ctx: next,
        variant: cache.variant,
      };
    };
    // při přejíždění zůstávají popisky na své straně, dokud se tam vejdou; jinak se hledá znovu
    for (const way of opened ? [] : ways) {
      const result = layout(way, true);
      if (!result.over && !result.cost[0]) return result;
    }
    let best;
    for (const way of ways) {
      const result = layout(way, false);
      if (!best || result.over < best.over) best = result;
      if (!result.over) break;
    }
    return best;
  }

  /** Zvýrazní sloupec (nebo bod spojnice) a na časové ose ukáže na posuvníku, ke kterému okamžiku popisky patří. */
  markColumn(column) {
    const { graph, ctx, plan, size } = this.drawn;
    const { svg, when } = this.view;
    const barTop = plan.above.extent;
    const x = (column.left + column.right) / 2;
    const line = this.card.config.graph.chart_type === 'line';
    const marks = ['above', 'below']
      .filter((side) => column[side])
      .map((side) => {
        const dir = side === 'above' ? -1 : 1;
        const zero = barTop + (dir > 0 ? ctx.barHeight : 0) + dir * GRAPH.ZERO;
        const tip = zero + dir * column[side] * size;
        return line
          ? `<line class="mark" x1="${x}" x2="${x}" y1="${zero}" y2="${tip}"/><circle class="mark" cx="${x}" cy="${tip}" r="5"/>`
          : `<rect class="mark" x="${column.left - 1}" width="${column.right - column.left + 2}" y="${Math.min(zero, tip)}" height="${Math.abs(tip - zero)}" rx="2"/>`;
      });
    const mask = this.card.drawing.underPast ? ' mask="url(#cut-past-under)"' : '';
    svg.insertAdjacentHTML('beforeend', `<g${mask}>${marks.join('')}</g>`);
    // na ose hodnoty je podstatná hodnota, a tu ukazuje popisek
    when.hidden = this.card.graphMode.axis !== 'time';
    if (when.hidden) return;
    when.textContent = formatMoment(middle(column), graph.columns, this.card.hass);
    when.style.top = `${barTop + ctx.barHeight / 2}px`;
    const half = when.offsetWidth / 2;
    when.style.left = `${clamp(x, half, ctx.width - half)}px`;
  }

  /** Současná verze zobrazených popisků zmizí, a s ní i popisky, které by zpod historických jen vykukovaly. */
  coverLive(live, visible) {
    const { drawing } = this.card;
    const replaced = new Set(visible.map((b) => b.live));
    const boxOf = (b) => ({ left: b.node.offsetLeft, width: b.node.offsetWidth, top: b.top, height: b.height });
    const boxes = visible.map(boxOf);
    live.forEach((b) => {
      const box = boxOf(b);
      b.node.classList.toggle('gone', replaced.has(b) || boxes.some((o) => overlaps(o, box)));
    });
    [...drawing.lines.children, ...drawing.halo.children].forEach((l) =>
      l.classList.toggle('gone', replaced.has(l.owner)),
    );
  }

  /** Aktuální hodnota v čase t, null = není známá. */
  currentAt(t) {
    const { entity, attribute } = this.card.sources.current;
    const record = this.recordAt(entity, t);
    const raw = attribute ? record?.a?.[attribute] : record?.s;
    return isNum(raw) ? Number(raw) : null;
  }
}
