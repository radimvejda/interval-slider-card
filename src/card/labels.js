import { previews } from './previews.js';
import { heightOf } from '../config/height.js';
import { GRAPH } from '../graph/columns.js';
import { hasContent, makeCtx, placeBlock } from '../layout/geometry.js';
import { findLayout } from '../layout/search.js';
import { widen } from '../layout/widen.js';
import { asText, setText } from '../utils.js';

const ROW_GAP = 4; // mezera mezi částmi řádku
const NAME_LEAST = 36; // užší zkrácený název se raději skryje

/** Popisky karty: jejich obsah, rozměry a výběr rozložení, které se vejde do výšky karty. */
export class Labels {
  constructor(card) {
    this.card = card;
  }

  /** Zapomene předchozí rozložení. */
  reset() {
    this.width = 0; // šířka, pro kterou platí poslední rozložení
    this.fitLevel = 0; // stupeň zkrácení popisků, 0 = bez zkrácení
    this.held = null; // poslední rozložení, které platí po dobu posouvání úchytu
    this.cache = {};
    this.spareCache = {}; // totéž pro graf roztažený do volného místa
  }

  /** Vyplní blok popisku (text, ikony) před změřením; text a stav entity mohou být i z historie. */
  fill(b, format = (cfg) => this.card.format.row(cfg), stateOf = (id) => this.card.hass.states[id]) {
    b.node.style.display = '';
    b.node.style.maxWidth = '';
    b.node.classList.remove('wide', 'named');
    b.cutWidth = 0;
    b.rows.forEach((r) => {
      setText(r.value, format(r.cfg));
      if (r.name) {
        const text = asText(
          this.card.templates.value(r.cfg.name) ?? this.card.hass.states[r.cfg.entity]?.attributes.friendly_name,
        );
        setText(r.name, text);
        r.name.hidden = !text;
      }
      if (r.icon && r.cfg.entity) {
        r.icon.hass = this.card.hass;
        r.icon.stateObj = stateOf(r.cfg.entity);
      }
    });
  }

  /** Změří vyplněné bloky; čtou se najednou, aby prohlížeč nepřepočítával stránku po každém z nich. */
  measure(blocks) {
    blocks.forEach((b) => {
      b.width = b.node.offsetWidth;
      b.fullWidth = b.width; // původní šířka (před případným zkrácením)
      b.height = b.node.offsetHeight;
    });
  }

  /** Vybere a změří popisky, které se vůbec zobrazí (skryje prázdné a nulové intervaly). */
  collect(ctx) {
    const v = this.card.values;
    const intervals = this.card.intervals
      .filter((i) => {
        const a = v[i.from];
        const b = v[i.to];
        i.node.style.display = 'none';
        i.mode = null;
        i.dropped = false;
        // interval s nulovou šířkou nedává smysl, zcela se skryje
        if (a === null || b === null || !hasContent(i) || Math.abs(ctx.toX(a) - ctx.toX(b)) < 0.5) return false;
        this.fill(i);
        i.x1 = Math.min(ctx.toX(a), ctx.toX(b));
        i.x2 = Math.max(ctx.toX(a), ctx.toX(b));
        i.anchor = (i.x1 + i.x2) / 2;
        return true;
      })
      .sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));

    const points = this.card.points
      .filter((p) => {
        p.node.style.display = 'none';
        p.mode = null;
        // náhradní konec rozsahu (min nebo max bez známé hodnoty) se jako hodnota bodu neukazuje
        const known =
          p.key === 'min' ? this.card.hasBound.start : p.key === 'max' ? this.card.hasBound.target : v[p.key] !== null;
        const down = this.card.isDown(this.card.sources[p.key]);
        if (!p.show || !(known || down)) return false;
        this.fill(p);
        // nedostupný bod nemá polohu, popisek zůstane na svém konci posuvníku
        const place = { min: v.min, start: v.min, current: v.start ?? v.min, target: v.max, max: v.max }[p.key];
        p.anchor = ctx.toX(down ? place : v[p.key]);
        p.x1 = p.x2 = p.anchor;
        return true;
      })
      .sort((a, b) => a.anchor - b.anchor);

    this.measure([...intervals, ...points]);
    [...intervals, ...points].forEach((b) => placeBlock(ctx, b));
    intervals.forEach((i) => {
      i.fits = i.width + 8 <= i.x2 - i.x1;
    });
    return { intervals, points };
  }

  /** Jedno rozložení při aktuálním stupni zhuštění; drop = kolik nejširších intervalů vynechat, limits = možné výšky grafu. */
  arrange(width, drop, graph, limits, cache = this.cache, keep = false) {
    // výška popisků intervalů se měří u všech (i skrytých), ať vzdálenosti čar nezávisí na tom, co je právě vidět
    const filled = this.card.intervals.filter(hasContent);
    filled.forEach(({ node }) => {
      Object.assign(node.style, { display: '', maxWidth: '' });
      node.classList.remove('wide', 'named');
    });
    const labelHalf = Math.max(10, ...filled.map(({ node }) => node.offsetHeight / 2));
    const ctx = makeCtx(
      width,
      this.card.values,
      this.card.config,
      this.card.handles.bar.offsetHeight || 20,
      labelHalf,
      { graph, overlap: this.card.overlap, ...(graph ? limits : { sizes: [0] }) },
    );
    const collected = this.collect(ctx);
    const measured = collected.points;
    const total = collected.intervals.length;
    const intervals = collected.intervals.slice(0, total - drop);
    collected.intervals.slice(total - drop).forEach((i) => {
      i.dropped = true;
      i.node.style.display = 'none';
    });

    const shape = graph && [
      limits.sizes,
      limits.layers,
      limits.cap,
      ...[graph.left, graph.right].map(Math.round),
      ...graph.columns.flatMap((c) => [c.above, c.below].map((part) => Math.round(part * 50))),
    ];
    const key = [
      width,
      shape,
      ...[...measured, ...intervals].map((b) =>
        [
          b.position,
          b.defaultSide,
          Math.round(b.x1),
          Math.round(b.x2),
          Math.round(b.fullWidth ?? b.width),
          Math.round(b.height),
        ].join(':'),
      ),
    ].join('|');
    const {
      hidden,
      plan,
      cost: [lost],
    } = findLayout(ctx, measured, intervals, { cache, key, keep });
    hidden.forEach((b) => {
      b.node.style.display = 'none';
    });
    return { ctx, plan, total, lost, height: plan.above.extent + ctx.barHeight + plan.below.extent };
  }

  /** Popisky intervalů zkrácené kvůli výšce karty rozšíří v hotovém rozložení tak, jak to dovolí místo kolem každého z nich. */
  widen(ctx, plan) {
    if (!this.fitLevel) return;
    const spans = [plan.above, plan.below].flatMap(({ lanes }) => lanes.flat()).filter((b) => b.kind === 'span');
    spans.forEach(({ node }) => node.classList.add('wide', 'named'));
    const wishes = spans.map((b) => {
      const full = b.node.offsetWidth;
      const rows = b.rows
        .filter((r) => r.name?.offsetWidth)
        .map((r) => ({ name: r.name.offsetWidth + ROW_GAP, row: r.value.parentNode.offsetWidth }));
      const without = (least) => Math.max(0, ...rows.map(({ name, row }) => row - name + Math.min(name, least)));
      const others = b.rows.filter((r) => !r.name?.offsetWidth).map((r) => r.value.parentNode.offsetWidth);
      const caption = b.captionNode?.offsetWidth || 0;
      const bare = rows.length ? Math.max(caption, without(0), ...others) : full;
      // názvy se vrátí, jen když kvůli nim popisek není vyšší
      const named = b.node.offsetHeight > b.height ? Infinity : without(NAME_LEAST + ROW_GAP);
      return { b, full, named, bare };
    });
    const widened = widen(ctx, plan, wishes);
    spans.forEach((b) => {
      b.node.classList.toggle('wide', widened.has(b));
      b.node.classList.toggle('named', !!widened.get(b));
    });
  }

  /** Výška všeho v kartě nad plochou slideru a pod ní (okraje, nadpis, upozornění). */
  chrome() {
    const card = this.card.cardNode.getBoundingClientRect();
    const stage = this.card.stage.getBoundingClientRect();
    const scale = card.width / this.card.cardNode.offsetWidth || 1;
    return (
      (stage.top - card.top) / scale + (parseFloat(getComputedStyle(this.card.stage.parentNode).paddingBottom) || 0)
    );
  }

  /** Najde rozložení popisků a výšku grafu pro současnou šířku a výšku karty a vykreslí je. */
  update() {
    const { card } = this;
    if (!card.values || !card.hass) return;
    const width = card.stage.clientWidth;
    if (!width) return;
    const { height: fixed, limit } = heightOf(card.config, card.place === 'grid');
    const {
      min_height: least,
      graph: { max_height: most, max_layers: layers },
    } = card.config;
    const space = {
      width,
      limit,
      fixed: !!fixed,
      least: Number(least) || 0,
      budget: limit ? limit - this.chrome() : Infinity, // kolik místa zbývá na popisky, posuvník a graf
      graph: card.history.columns(width),
      cap: Number(most) || Infinity, // nejvyšší graf, který dovolí nastavení
      layers: Math.max(0, Math.round(Number(layers) || 0)),
    };
    // úplné hledání zkouší postupně výšky grafu, stupně zkrácení a strany popisků; při posouvání úchytu proto platí poslední
    // výsledek, dokud se popisky vejdou a žádný další se nezkrátí ani neskryje
    const { result, size } = this.keepHeld(space) || this.search(space);
    this.draw(space, result, size);
  }

  /** Rozložení z minulého kroku posouvání úchytu, null = neposouvá se, nebo už nevyhovuje. */
  keepHeld({ width, limit, budget, graph }) {
    const { held } = this;
    if (!this.card.handles.drag || held?.width !== width) return null;
    const result = this.arrange(width, held.drop, graph, held.limits, held.cache, true);
    const fits = result.lost <= held.lost && result.height <= Math.max(limit ? budget : 0, held.height) + 0.5;
    return fits ? { result, size: result.plan.size } : null;
  }

  /** Úplné hledání rozložení. */
  search(space) {
    const { width, graph, cap, layers } = space;
    const auto = cap === Infinity && !layers;
    const fitted = this.fitHeight(space, auto);
    if (this.card.preview) {
      const reduced = graph && !auto && fitted.cap < cap;
      const detail = { config: this.card.rawConfig, size: reduced ? Math.round(fitted.result.plan.size) : null };
      previews.dispatchEvent(new CustomEvent('graph', { detail }));
    }
    const { result, used, size } =
      graph && auto ? this.fillSpare(space, fitted) : { ...fitted, size: fitted.result.plan.size };
    this.held = {
      ...used,
      width,
      drop: fitted.drop,
      lost: result.lost,
      height: result.height,
      limits: { ...used.limits, sizes: [result.plan.size] },
    };
    return { result, size };
  }

  /** Zmenšuje graf a zkracuje a skrývá popisky, dokud se nevejdou do výšky karty. */
  fitHeight({ width, limit, budget, graph, cap: most, layers }, auto) {
    let sizes = [most];
    if (auto) sizes = this.card.overlap === 'tips' ? GRAPH.AUTO : GRAPH.AUTO.slice(0, 1);
    // výška grafu se při posouvání nemění, aby karta neposkakovala
    if (this.card.handles.drag && sizes.includes(this.graphSize)) sizes = [this.graphSize];
    let cap = most;
    // začne se o stupeň níž, než vyšlo minule, ať se nepočítá všechno znovu
    let level = limit && this.width === width ? Math.max(0, this.fitLevel - 1) : 0;
    let drop = 0;
    for (;;) {
      for (let i = 1; i <= 5; i++) this.card.stage.classList.toggle(`fit${i}`, level >= i);
      this.fitLevel = level;
      const allowed = sizes.filter((x) => x <= cap);
      const used = { limits: { sizes: allowed.length ? allowed : [cap], layers, cap }, cache: this.cache };
      const result = this.arrange(width, drop, graph, used.limits);
      const { size } = result.plan;
      const done = { result, used, drop, cap };
      if (result.height <= budget + 0.5) return done;
      // na pevnou výšku se nejdřív zmenší graf, teprve potom se zkracují popisky
      if (graph && size > GRAPH.LOW) cap = Math.max(GRAPH.LOW, size - Math.ceil(result.height - budget));
      else if (level < 5) level++;
      else if (drop < result.total) drop++;
      else return done;
    }
  }

  /** Graf bez omezení výšky vyplní zbytek pevné nebo minimální výšky karty a při plném překryvu i místo mezi popisky. */
  fillSpare({ width, budget, fixed, least, graph }, { result, used, drop }) {
    const found = { result, used, size: result.plan.size };
    const wanted = fixed ? budget : Math.min(budget, least - this.chrome());
    const spare = Math.floor((wanted - result.height) / (graph.above + graph.below));
    // vyšší graf může odsunout i popisky, proto se zkouší postupně menší přírůstky a nakonec původní výška
    for (const part of spare > 0 ? [1, 0.75, 0.5, 0.25, 0] : []) {
      const size = Math.floor(result.plan.size + part * spare);
      found.used = { limits: { sizes: [size] }, cache: this.spareCache };
      found.result = this.arrange(width, drop, graph, found.used.limits, found.used.cache);
      if (found.result.height > wanted + 0.5 && part) continue;
      found.size = size;
      break;
    }
    const { above, below } = found.result.plan;
    if (this.card.overlap === 'full') found.size = Math.max(found.size, Math.min(above.free, below.free));
    return found;
  }

  /** Vykreslí hotové rozložení s grafem vysokým size. */
  draw({ width, graph }, result, size) {
    const { drawing, handles, popup } = this.card;
    this.width = width;
    this.graphSize = size;
    this.widen(result.ctx, result.plan);
    drawing.graph(result.ctx, result.plan, graph, size);
    drawing.labels(result.ctx, result.plan, size);
    handles.draw(result.ctx, result.plan);
    this.applyHeight();
    if (!popup.view) return;
    popup.drawn = { graph, size, ...result };
    popup.placeHits();
    if (popup.isOpen) popup.show(handles.drag ? null : popup.x, true);
  }

  /** Pevná, minimální nebo maximální výška karty. */
  applyHeight() {
    const { min_height: min, max_height: max } = this.card.config;
    const { height } = heightOf(this.card.config, this.card.place === 'grid');
    const px = (v) => (Number(v) ? `${Number(v)}px` : '');
    Object.assign(this.card.cardNode.style, { height: px(height), maxHeight: height ? '' : px(max) });
    this.card.stage.style.minHeight = !height && Number(min) ? `${Math.max(0, Number(min) - this.chrome())}px` : '';
  }
}
