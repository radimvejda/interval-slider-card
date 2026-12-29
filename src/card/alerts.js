import { HANDLE_BOUND, KEYS } from '../constants.js';
import { describe } from '../strings/index.js';
import { asText, el } from '../utils.js';

/** Upozornění nahoře v kartě. */
export class Alerts {
  constructor(card) {
    this.card = card;
  }

  /** Varování o entitách (jako u karet HA) a opravy v konfiguraci. */
  show() {
    const hass = this.card.hass;
    const t = this.card.texts;
    const missing = [...this.card.entityIds]
      .filter((id) => !hass.states[id])
      .map((id) => [
        'warning',
        hass.localize?.('ui.panel.lovelace.warning.entity_not_found', { entity: id }) || `${t.entity_not_found}: ${id}`,
      ]);
    const invalid = KEYS.map((k) => this.card.sources[k])
      .filter(
        (src) =>
          src?.entity &&
          !src.bound &&
          hass.states[src.entity] &&
          this.card.read(src) === null &&
          !this.card.isDown(src),
      )
      .map((src) => ['warning', t.not_numeric(src.entity, hass.states[src.entity].state)]);
    const failed = [...this.card.templates.used]
      .filter(([template]) => this.card.templates.results.get(template)?.error)
      .map(([template, where]) => [
        'warning',
        t.template_error(where, this.card.templates.results.get(template).error),
      ]);
    const templated = KEYS.filter((k) => this.card.sources[k]?.template).map((k) => [
      k,
      this.card.templates.results.get(this.card.sources[k].template),
    ]);
    const textual = templated
      .filter(([k, r]) => r && !r.error && this.card.read(this.card.sources[k]) === null)
      .map(([k, r]) => ['warning', t.not_numeric(k, asText(r.value))]);
    // opravy konfigurace v jednom upozornění; otevření editoru karty je zapíše
    const fixed = this.card.fixes.length ? [['info', t.config_fixed(describe(t, this.card.fixes))]] : [];
    const ignored = this.card.unknown.length ? [['warning', t.config_ignored(describe(t, this.card.unknown))]] : [];
    const { min, max } = this.card.values;
    // rozsah převzatý ze startu nebo cíle smí být nulový (start = cíl), nastavený min a max ne
    // dokud nejsou známé všechny body ze šablon, rozsah se nehodnotí
    const pending = templated.some(([, r]) => !r);
    const range =
      pending ||
      KEYS.some((k) => this.card.isDown(this.card.sources[k])) ||
      max > min ||
      (max === min && !(this.card.sources.min && this.card.sources.max))
        ? []
        : [['warning', t.bad_range(max, min)]];
    const handles = Object.entries(HANDLE_BOUND)
      .filter(
        ([k, bound]) => this.card.handles.enabled[k] && this.card.handles.controls[k].info && !this.card.sources[bound],
      )
      .map(([k, bound]) => ['warning', t.handle_off(t.points[k], t.points[bound])]);
    const list = [
      ...missing,
      ...invalid,
      ...failed,
      ...textual,
      ...range,
      ...handles,
      ...this.graphAlerts(),
      ...ignored,
      ...fixed,
    ];
    const key = JSON.stringify(list);
    if (key === this.shown) return;
    this.shown = key;
    this.box.textContent = '';
    for (const [type, text] of list) {
      const alert = el('ha-alert', '', this.box);
      alert.setAttribute('alert-type', type);
      alert.textContent = text;
    }
  }

  graphAlerts() {
    if (!this.card.config.graph.intensity) return [];
    const t = this.card.texts;
    const list = [];
    if (this.card.history.needsCurrent && !this.card.sources.current?.entity) list.push(t.graph_current);
    ['start_time', 'end_time']
      .filter((key) => this.card.history.time(key, 0) === null)
      .forEach((key) =>
        list.push(t.graph_no_time(t.labels[key], this.card.hass.states[this.card.config.graph[key]].state)),
      );
    if (this.card.history.data?.error) {
      list.push(t.graph_failed(this.card.history.data.error));
    } else if (this.card.history.data) {
      this.card.history
        .sources()
        .filter((s, i) => this.card.hass.states[s.entity] && !this.card.history.data.lists[i].length)
        .forEach((s) => list.push(t.graph_no_history(s.entity)));
    }
    return list.map((text) => ['warning', text]);
  }
}
