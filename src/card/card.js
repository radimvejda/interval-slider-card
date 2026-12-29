import { Alerts } from './alerts.js';
import { applyShape, paint } from './appearance.js';
import { blockBuilders } from './blocks.js';
import { Drawing } from './drawing.js';
import { Formatter } from './formatter.js';
import { GraphHistory } from './graph-history.js';
import { Handles } from './handles.js';
import { HistoryPopup } from './history-popup.js';
import { Labels } from './labels.js';
import { LiveTemplates } from './live-templates.js';
import { gridRows } from '../config/height.js';
import { RANGE_FROM, normalize, rangeOwner, source, templatesIn } from '../config/normalize.js';
import { ENUMS, GRAPH_DEFAULTS } from '../config/options.js';
import { sanitize } from '../config/sanitize.js';
import { ACTIONS, KEYS } from '../constants.js';
import { bindHaActions, hasAction } from '../ha/elements.js';
import { entityRange, isDown } from '../ha/entities.js';
import { stringsFor } from '../strings/index.js';
import { STYLES } from '../styles.js';
import { el, flag, isNum, ordered } from '../utils.js';

/** Karta: konfigurace, stavy z Home Assistantu a hodnoty bodů. Ostatní práci dělají její části. */
export class IntervalSliderCard extends HTMLElement {
  constructor() {
    super();
    this.templates = new LiveTemplates(this);
    this.history = new GraphHistory(this);
    this.format = new Formatter(this);
    this.alerts = new Alerts(this);
    this.handles = new Handles(this);
    this.drawing = new Drawing(this);
    this.labels = new Labels(this);
    this.popup = new HistoryPopup(this);
  }

  static getStubConfig() {
    return {
      min: { value: 0 },
      start: { value: 20 },
      current: { value: 45 },
      target: { value: 80 },
      max: { value: 100 },
    };
  }

  static getConfigElement() {
    return document.createElement('interval-slider-card-editor');
  }

  setConfig(config) {
    this.rawConfig = JSON.stringify(config);
    const { config: fixed, notes, unknown } = sanitize(config);
    const c = normalize(fixed);
    this.fixes = notes;
    this.unknown = unknown;
    // interval bez platných krajních bodů se přeskočí
    c.intervals = (c.intervals || []).filter((i) => KEYS.includes(i.from) && KEYS.includes(i.to));
    this.config = c;
    this.sources = Object.fromEntries(KEYS.map((k) => [k, source(c[k])]));
    for (const bound of Object.keys(RANGE_FROM)) {
      const owner = rangeOwner(c, bound);
      if (!owner) continue;
      this.sources[bound] = { entity: c[owner].entity, bound };
      c[bound] = { ...c[bound], entity: undefined, value: undefined };
    }
    this.handles.reset();
    this.templates.use(templatesIn(c));
    // u climate/fan/cover je hodnota v atributu, ne ve stavu
    for (const k of ['start', 'target']) {
      const attribute = this.handles.info(k)?.attribute;
      const t = this.sources[k];
      if (attribute && t?.entity && !t.attribute) this.sources[k] = { ...t, attribute, implied: true };
    }
    this.overlap = ENUMS.overlap.includes(c.graph.overlap) ? c.graph.overlap : GRAPH_DEFAULTS.overlap;
    this.graphMode = Object.fromEntries(
      ['axis', 'time_range', 'width'].map((k) => [k, ENUMS[k].includes(c.graph[k]) ? c.graph[k] : GRAPH_DEFAULTS[k]]),
    );
    this.build();
    if (this._hass) this.update();
  }

  get hass() {
    return this._hass;
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this.config) return;
    if (!old) {
      this.templates.sync();
      this.history.sync();
    }
    if (
      !old ||
      ['themes', 'locale', 'formatEntityState', 'formatEntityAttributeValue'].some((k) => old[k] !== hass[k]) ||
      [...this.entityIds].some((id) => old.states[id] !== hass.states[id])
    ) {
      this.update();
    }
  }

  /** Výsledky šablon chodí po jednom, karta se překreslí jednou za snímek. */
  queueUpdate() {
    if (this.queued) return;
    this.queued = requestAnimationFrame(() => {
      this.queued = null;
      this.update();
    });
  }

  /** Texty v jazyce nastaveném v HA. */
  get texts() {
    return stringsFor(this._hass.locale?.language);
  }

  connectedCallback() {
    this.templates.sync();
    this.history.sync();
    // graf podle času se posouvá, i když se žádná hodnota nemění
    clearInterval(this.ticker);
    if (this.config?.graph.intensity && this.graphMode.axis === 'time')
      this.ticker = setInterval(() => this.queueUpdate(), 60000);
    this.resizeObserver =
      this.resizeObserver ||
      new ResizeObserver(() => {
        // jen změna šířky, jinak by změna výšky vyvolávala smyčku
        if (this.stage && this.stage.clientWidth !== this.labels.width) this.labels.update();
      });
    if (this.stage) this.resizeObserver.observe(this.stage);
  }

  disconnectedCallback() {
    this.templates.sync();
    this.history.sync();
    clearInterval(this.ticker);
    cancelAnimationFrame(this.queued);
    this.queued = null;
    this.resizeObserver?.disconnect();
    this.popup.hide();
    this.handles.release();
  }

  // Masonry rozkládá karty podle této výšky (1 = 50 px)
  getCardSize() {
    return Math.max(1, Math.ceil((this.offsetHeight || 200) / 50));
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, ...gridRows(this.config || {}) };
  }

  // „grid“ = karta je v sekci
  get layout() {
    return this.place;
  }

  set layout(place) {
    this.place = place;
    this.labels.update();
  }

  /** Vytvoří prvky karty podle konfigurace; hodnoty a polohy doplní update(). */
  build() {
    this.popup.hide();
    this.popup.reset();
    const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLES}</style>`;
    const { theme, title, graph } = this.config;
    // motiv jen pro tuto kartu nastaví prvek HA, který ho nastavuje i pohledům: včetně odvozených barev a tmavého základu
    const host = theme ? el('hui-view-container', '', root) : root;
    host.theme = theme;
    this.cardNode = el('ha-card', '', host);
    this.handles.thinHeight = applyShape(this.cardNode, this.config);
    // nadpis a odsazení obsahu styluje ha-card
    const bare = flag(this.config.no_background, undefined, false);
    this.cardNode.classList.toggle('no-background', bare);
    if (title) el('h1', 'card-header', this.cardNode).textContent = title;
    const content = el('div', 'card-content', this.cardNode);

    const shield = this.bindCardActions();
    this.alerts.box = shield(el('div', 'alerts', content));
    this.alerts.shown = '';

    this.resizeObserver?.disconnect();
    this.stage = el('div', `stage ${this.handles.thinHeight ? 'thin' : 'wide'}`, content);
    this.labels.reset();
    this.drawing.build(this.stage, bare);
    const past = !!graph.intensity && flag(graph.history_popup, undefined, false);
    this.popup.hits = past ? { above: el('div', 'hit', this.stage), below: el('div', 'hit', this.stage) } : {};
    this.handles.build(this.stage, shield);

    // entity, po jejichž změně se karta překreslí; další přidají řádky popisků
    this.entityIds = new Set(
      [...Object.values(this.sources).map((s) => s?.entity), graph.intensity, graph.start_time, graph.end_time].filter(
        Boolean,
      ),
    );
    const { pointBlock, spanBlock } = blockBuilders(this, shield);
    this.points = KEYS.filter((k) => this.sources[k]).map((key) => pointBlock(key));
    this.intervals = this.config.intervals.map((i) => spanBlock(i));
    this.popup.view = null;
    if (past) this.popup.build(this.config.intervals, pointBlock, spanBlock);
    if (this.isConnected) this.connectedCallback();
  }

  /** Akce karty; platí mimo popisky, upozornění a posuvník, kterým jde hýbat. Vrací funkci, která prvek od nich oddělí. */
  bindCardActions() {
    const used = ACTIONS.some((a) => hasAction(this.config[a]));
    // klepnutí prstem do grafu ukáže hodnoty z historie místo akce karty a klepnutí mimo ně je jen skryje
    if (used) this.bindActions(this.cardNode, this.config, (action) => action === 'tap' && this.popup.graphTapped);
    this.cardNode.addEventListener(
      'pointerdown',
      (e) => {
        this.popup.graphTapped = e.pointerType === 'touch' && this.popup.isOpen && !e.target.closest('button,.bar');
      },
      true,
    );
    this.cardNode.addEventListener(
      'keydown',
      () => {
        this.popup.graphTapped = false;
      },
      true,
    );
    return (node, active = () => true) => {
      const stop = (e) => {
        if (active()) e.stopPropagation();
      };
      if (used)
        ['touchstart', 'touchend', 'touchcancel', 'mousedown', 'click', 'keydown'].forEach((name) =>
          node.addEventListener(name, stop),
        );
      return node;
    };
  }

  /** Číselná hodnota zdroje bodu, null = není známá. */
  read(src) {
    if (!src) return null;
    if (src.number !== undefined) return src.number;
    const st = this._hass.states[src.entity];
    if (src.bound) return st ? entityRange(src.entity, st.attributes)[src.bound] : null;
    let raw = src.attribute ? st?.attributes[src.attribute] : st?.state;
    if (src.template) raw = this.templates.value(src.template);
    return isNum(raw) ? Number(raw) : null;
  }

  /** Entita bodu je nedostupná nebo zrovna nemá hodnotu, kterou úchyt ovládá (vypnuté topení). */
  isDown(src) {
    if (!src?.entity || src.bound) return false;
    const st = this._hass.states[src.entity];
    return isDown(st) || (!!st && !!src.implied && this.read(src) === null);
  }

  /** Načte hodnoty bodů a překreslí celou kartu. */
  update() {
    this.history.sync(); // začátek průběhu se mohl posunout před načtenou historii
    const v = Object.fromEntries(KEYS.map((k) => [k, this.read(this.sources[k])]));
    this.hasBound = { start: v.min !== null, target: v.max !== null };
    // rozsah slideru: chybějící min převezme start, chybějící max převezme cíl (v obráceném pořadí naopak); aktuální
    // hodnota za nimi rozsah rozšíří, jinak by na slideru neležela na svém místě
    const [low, high] = ordered(v);
    v.min = v.min ?? (low === null ? 0 : Math.min(low, v.current ?? low));
    v.max = v.max ?? (high === null ? 100 : Math.max(high, v.current ?? high));
    for (const k of ['start', 'target']) {
      if (this.handles.pending[k] !== null && v[k] === this.handles.pending[k]) this.handles.pending[k] = null;
      const live = this.handles.drag?.key === k ? this.handles.drag.value : this.handles.pending[k];
      if (live !== null) v[k] = live;
    }
    this.values = v;
    this.handles.controls = { start: this.handles.control('start', v), target: this.handles.control('target', v) };
    this.alerts.show();
    paint(this);
    this.labels.update();
  }

  /** Akce prvku podle konfigurace cfg; skip rozhodne, že se akce nemá provést. */
  bindActions(target, cfg, skip) {
    const config = { entity: cfg.entity, ...Object.fromEntries(ACTIONS.map((a) => [a, cfg[a] || { action: 'none' }])) };
    bindHaActions(target, { hasHold: hasAction(cfg.hold_action), hasDoubleClick: hasAction(cfg.double_tap_action) });
    // akci (more-info, navigate, url, toggle, perform-action...) provede samo HA
    target.addEventListener('action', (e) => {
      e.stopPropagation();
      if (skip?.(e.detail.action)) return;
      this.dispatchEvent(
        new CustomEvent('hass-action', { bubbles: true, composed: true, detail: { action: e.detail.action, config } }),
      );
    });
  }
}
