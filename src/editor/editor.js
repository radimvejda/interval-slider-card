import { previews } from '../card/previews.js';
import { colorText } from '../colors.js';
import { heightOf } from '../config/height.js';
import { RANGE_FROM, isKnown, normalize, rangeOwner } from '../config/normalize.js';
import {
  CARD_DEFAULTS,
  EDITOR_COLORS,
  ENTRY_DEFAULTS,
  GRAPH_DEFAULTS,
  INTERVAL_DEFAULTS,
  POINT_DEFAULTS,
} from '../config/options.js';
import { layerOf, sanitize } from '../config/sanitize.js';
import { HANDLE_BOUND, KEYS } from '../constants.js';
import { HEIGHT_KEYS, heightHelp, heightMode } from './height.js';
import { INTERVAL_CONTEXT, makeSchema } from './schema.js';
import { controlled, entityRange } from '../ha/entities.js';
import { describe, stringsFor } from '../strings/index.js';
import { asText, compact, el, isEmpty } from '../utils.js';

const thicknessOk = (t) => (t >= 2 && t <= 8) || (t >= 20 && t <= 80);
const cleanEntry = (e) => compact(e, ENTRY_DEFAULTS);

// pevné pořadí intervalů v editoru: podle začátku, pak podle konce
const sortIntervals = (list) =>
  [...list].sort((a, b) => KEYS.indexOf(a.from) - KEYS.indexOf(b.from) || KEYS.indexOf(a.to) - KEYS.indexOf(b.to));

/** Vizuální editor karty; pole kreslí formulář HA (ha-form) podle schématu. */
export class IntervalSliderCardEditor extends HTMLElement {
  constructor() {
    super();
    this._onGraph = ({ detail: { config, size } }) => {
      if (config !== JSON.stringify(this._config) || size === (this._graphSize ?? null)) return;
      this._graphSize = size;
      this._render();
    };
  }

  connectedCallback() {
    previews.addEventListener('graph', this._onGraph);
  }

  disconnectedCallback() {
    previews.removeEventListener('graph', this._onGraph);
  }

  setConfig(config) {
    const { config: fixed, notes } = sanitize(config);
    this._config = fixed;
    this._fixes = notes;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  get _t() {
    return stringsFor(this._hass.locale?.language);
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) this._create();
    this._form.hass = this._hass;
    const config = normalize(this._config);
    // řádky z Rozvržení přebíjejí pevnou výšku, pole ji proto jen ukazuje; minimum a maximum zůstávají jako meze řádků
    const { fromLayout, height } = heightOf(config, this._section);
    const locked = !!fromLayout && ['fixed', undefined].includes(heightMode(config));
    this._heightMode = locked ? 'fixed' : heightMode(config) || this._heightMode || 'min';
    this._heightLocked = locked;
    // schéma se předá, jen když se změnilo (jazyk, vzorky barev, skryté volby), jinak se formulář nepřekresluje celý
    const schema = makeSchema(config, this._t, this._hass.states, {
      graphSize: this._graphSize ?? null,
      heightLocked: locked,
    });
    const key = JSON.stringify(schema);
    if (this._schemaKey !== key) {
      this._schemaKey = key;
      this._form.schema = schema;
    }
    this._form.data = {
      ...CARD_DEFAULTS,
      ...this._formData(config),
      height_mode: this._heightMode,
      height_value: locked ? height : config[HEIGHT_KEYS[this._heightMode]],
    };
    if (this._fixes.length) this._offerFixes();
  }

  /** Vytvoří formulář a upozornění nad ním. */
  _create() {
    this._warn = el('ha-alert', '', this);
    this._warn.alertType = 'warning';
    this._warn.hidden = true;
    this._warn.style.marginBottom = 'var(--ha-space-3, 12px)';
    this._form = el('ha-form', '', this);
    // okno intervalu: vazby mezi poli seznam HA nepředává
    this._form.addEventListener('show-dialog', ({ detail: { dialogParams: params } }) => {
      if (!params?.schema?.some((f) => f.name === 'from')) return;
      params.schema = params.schema.map((f) => ({ ...f, context: INTERVAL_CONTEXT[f.name] }));
    });
    this._form.addEventListener('focusout', () => this._checkThickness());
    // seznam intervalů pojmenovává nadpis jeho sekce
    this._form.computeLabel = (s) =>
      s.name === 'intervals' ? '' : s.label || this._t.labels[s.name] || s.title || s.name;
    this._form.computeHelper = (s) => {
      if (s.name === 'height_value') return heightHelp(this._config, this._heightMode, this._t, this._section);
      if (s.help || s.disabled) return s.help;
      if (s.name === 'value') return this._t.value_help.point;
      return this._t.helpers[s.name];
    };
    this._form.addEventListener('value-changed', (e) => {
      e.stopPropagation();
      this._warn.hidden = true;
      const config = this._fromForm(e.detail.value);
      // formulář se překreslí hned, nečeká, až HA vrátí uloženou konfiguraci
      this._config = config;
      this._render();
      this._save(config);
    });
  }

  /** Hodnoty formuláře převede na konfiguraci; výchozí hodnoty se do ní nezapisují. */
  _fromForm(value) {
    const config = { ...value };
    this._syncRange(config);
    this._syncHeight(config);
    this._thicknessEdited = config.bar_height !== this._config.bar_height || this._thicknessEdited;
    config.graph = compact(config.graph || {}, GRAPH_DEFAULTS);
    if (!Object.keys(config.graph).length) delete config.graph;
    KEYS.forEach((k) => {
      const point = { ...config[k] };
      if (point.entities) point.entities = point.entities.map(cleanEntry);
      // číslo z textového pole; rozepsané „1.“ zůstane textem, dokud není celé
      if (String(Number(point.value)) === point.value) point.value = Number(point.value);
      config[k] = compact(point, POINT_DEFAULTS);
      if (!Object.keys(config[k]).length) delete config[k];
    });
    if (config.intervals) {
      config.intervals = sortIntervals(config.intervals).map((i) =>
        compact(
          { ...i, layer: layerOf(i.layer) || i.layer, entities: (i.entities || []).map(cleanEntry) },
          INTERVAL_DEFAULTS,
        ),
      );
    }
    return compact(config, CARD_DEFAULTS);
  }

  /** Konfigurace pro formulář; ukazuje i výchozí hodnoty, aby bylo vidět, co je zvolené. */
  _formData(config) {
    // barva zapsaná v YAML jako pole [r, g, b] se ukáže jako text
    const colorsShown = (o) =>
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, EDITOR_COLORS.includes(k) ? colorText(v) : v]));
    const shown = (o) =>
      Object.fromEntries(
        Object.entries(colorsShown(o)).map(([k, v]) => [
          k,
          k in ENTRY_DEFAULTS && typeof v === 'boolean' ? (v ? 'yes' : 'no') : v,
        ]),
      );
    const entries = (list) => list.map((e) => ({ ...ENTRY_DEFAULTS, ...shown(e) }));
    const data = colorsShown(config);
    data.graph = { ...GRAPH_DEFAULTS, ...colorsShown(data.graph) };
    KEYS.forEach((k) => {
      data[k] = { ...POINT_DEFAULTS, ...shown(data[k]), value: asText(data[k].value) };
      if (data[k].entities) data[k].entities = entries(data[k].entities);
      const owner = k in RANGE_FROM && rangeOwner(config, k);
      if (owner) Object.assign(data[k], { entity: undefined, value: asText(this._bound(config[owner].entity, k)) });
    });
    if (data.intervals) {
      data.intervals = sortIntervals(data.intervals).map((i) => ({
        ...INTERVAL_DEFAULTS,
        ...shown(i),
        layer: String(i.layer ?? 'auto'),
        entities: entries(i.entities),
      }));
    }
    return data;
  }

  /** Překlepy se jen ohlásí, do konfigurace se opravy dostanou až s pokynem uživatele. */
  _offerFixes() {
    this._alert(this._t.editor_fixed(describe(this._t, this._fixes)));
    const button = el('ha-button', '', this._warn);
    button.slot = 'action';
    button.appearance = 'plain';
    button.textContent = this._t.fix;
    button.addEventListener('click', () => {
      this._warn.hidden = true;
      this._save(this._config);
    });
    this._fixes = [];
  }

  _alert(text) {
    this._warn.textContent = text;
    this._warn.hidden = false;
  }

  /** Pole a druh výšky převede na volbu konfigurace; dokud je uživatel nezmění, zůstane konfigurace, jak je. */
  _syncHeight(config) {
    const { height_value: value, height_mode: mode } = config;
    delete config.height_value;
    delete config.height_mode;
    if (this._heightLocked) return;
    if (value === this._config[HEIGHT_KEYS[this._heightMode]] && mode === this._heightMode) return;
    Object.values(HEIGHT_KEYS).forEach((key) => delete config[key]);
    this._heightMode = mode || 'min';
    config[HEIGHT_KEYS[this._heightMode]] = value || undefined;
  }

  /** Konec rozsahu (min nebo max) z entity, null = není známý. */
  _bound(entity, bound) {
    return entityRange(entity, this._hass.states[entity]?.attributes)[bound];
  }

  /**
   * Konce rozsahu převzaté z entity: formulář je ukazuje jako hodnotu, do konfigurace ale nepatří, zůstává tam nastavená
   * hodnota. Po vypnutí se převzaté číslo ponechá jako výchozí, když žádné nastavené není. U nově vybrané entity, ke které
   * chybí konec rozsahu, se převzetí zapne samo.
   */
  _syncRange(config) {
    const old = normalize(this._config);
    for (const bound of Object.keys(RANGE_FROM)) {
      const owner = rangeOwner(old, bound);
      if (!owner) continue;
      const { entity, value } = old[bound];
      const next = normalize(config);
      const kept = entity || !isEmpty(value) || rangeOwner(next, bound) || next[owner].entity !== old[owner].entity;
      config[bound] = { ...config[bound], entity, value: kept ? value : this._bound(old[owner].entity, bound) };
    }
    for (const [k, bound] of Object.entries(HANDLE_BOUND)) {
      const next = normalize(config);
      if (next[k].entity !== old[k].entity && controlled(next[k]) && !isKnown(next, bound))
        config[k] = { ...config[k], use_entity_range: true };
    }
  }

  /** Karta je v sekci dashboardu; HA to dává vědět prvku, ve kterém je editor. Bez něj rozhodne nastavení řádků. */
  get _section() {
    for (let node = this; node; node = node.parentNode || node.host) {
      if ('sectionConfig' in node) return !!node.sectionConfig;
    }
    return !!this._config.grid_options;
  }

  _save(config) {
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
  }

  /** Tloušťka mimo povolený rozsah se po opuštění pole smaže s upozorněním. */
  _checkThickness() {
    const raw = this._config?.bar_height;
    if (!this._thicknessEdited) return;
    this._thicknessEdited = false;
    if (isEmpty(raw) || thicknessOk(Number(raw))) return;
    const config = { ...this._config };
    delete config.bar_height;
    this._config = config;
    this._alert(this._t.thickness_removed(raw));
    this._save(config);
    this._render();
  }
}
