import { CONTROLS, domainOf, isPercentage } from '../ha/entities.js';
import { asText, formatNumber, isEmpty, isTemplate } from '../utils.js';

/** Texty hodnot ve formátu, který má uživatel nastavený v Home Assistantu. */
export class Formatter {
  constructor(card) {
    this.card = card;
  }

  /** Společná jednotka bodů, které vlastní nemají (číslo, šablona, entita bez jednotky). */
  unit() {
    for (const k of ['current', 'target', 'start', 'max', 'min']) {
      const src = this.card.sources[k];
      const st = src?.entity && this.card.hass.states[src.entity];
      if (!st) continue;
      const domain = domainOf(src.entity);
      const unit = !src.attribute
        ? st.attributes.unit_of_measurement
        : ['climate', 'water_heater'].includes(domain)
          ? this.card.hass.config?.unit_system?.temperature
          : isPercentage(src.entity) || domain === 'humidifier'
            ? '%'
            : null;
      if (unit) return unit;
    }
    return '';
  }

  /** Hodnota bodu s jednotkou: u entity ji formátuje HA (přesnost, formát čísel uživatele), jinak se použije stejný formát čísel. */
  point(key, n) {
    const src = this.card.sources[key];
    const st = src?.entity && this.card.hass.states[src.entity];
    const attribute = src?.bound ? CONTROLS[domainOf(src.entity)]?.[2] : src?.attribute;
    if (st && n === null) return this.card.hass.formatEntityState?.(st) ?? st.state;
    if (st && attribute) {
      const text = this.card.hass.formatEntityAttributeValue?.(st, attribute, n);
      if (text) return text;
    } else if (st) {
      // stav beze změny, ať zůstanou i koncové nuly
      const text = this.card.hass.formatEntityState?.(st, !src.bound && Number(st.state) === n ? st.state : String(n));
      if (text) return st.attributes.unit_of_measurement ? text : `${text} ${this.unit()}`.trim();
    }
    return `${formatNumber(n, this.card.hass.locale)} ${this.unit()}`.trim();
  }

  row(cfg) {
    const { primary } = cfg;
    // u bodu s entitou šablona mění jen text; při posouvání úchytu se ukazuje nastavovaná hodnota
    const moving =
      primary && (this.card.handles.drag?.key === primary || (this.card.handles.pending[primary] ?? null) !== null);
    if (primary ? cfg.entity && isTemplate(cfg.value) && !moving : !isEmpty(cfg.value)) {
      return this.card.templates.results.get(cfg.value)?.error
        ? this.card.texts.template_failed
        : asText(this.card.templates.value(cfg.value));
    }
    if (primary)
      return this.point(primary, this.card.isDown(this.card.sources[primary]) ? null : this.card.values[primary]);
    const st = this.card.hass.states[cfg.entity];
    if (!st) return this.card.texts.entity_not_found;
    if (cfg.attribute) {
      return this.card.hass.formatEntityAttributeValue?.(st, cfg.attribute) ?? String(st.attributes[cfg.attribute]);
    }
    return this.card.hass.formatEntityState?.(st) ?? `${st.state} ${st.attributes.unit_of_measurement || ''}`;
  }

  /** Časový úsek ve formátu a časovém pásmu z profilu uživatele, u jiného dne i s datem. */
  range(from, to) {
    const { language, time_format: format, time_zone: zone } = this.card.hass.locale || {};
    const timeZone = zone === 'server' ? this.card.hass.config?.time_zone : undefined;
    const [a, b] = [from, to].map((t) => new Date(t * 1000));
    const day = (d) => d.toLocaleDateString('en', { timeZone });
    return new Intl.DateTimeFormat(format === 'system' ? undefined : language, {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      ...(format === '12' ? { hourCycle: 'h12' } : format === '24' ? { hourCycle: 'h23' } : {}),
      ...(day(a) === day(new Date()) ? {} : { day: 'numeric', month: 'numeric' }),
    }).formatRange(a, b);
  }
}
