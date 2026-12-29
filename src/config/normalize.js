import { COLOR_KEYS, GRAPH_COLOR_KEYS, TEMPLATE_KEYS } from './options.js';
import { KEYS } from '../constants.js';
import { controlled } from '../ha/entities.js';
import { intervalName } from '../strings/index.js';
import { flag, isEmpty, isNum, isTemplate } from '../utils.js';

const toItem = (v) => (typeof v === 'string' ? { [isTemplate(v) ? 'value' : 'entity']: v } : v);

/** 42 | "sensor.x" | "{{ šablona }}" | {value, entity, attribute, ..., entities} */
const toPoint = (p) => {
  if (p === undefined || p === null || p === '') return {};
  if (isNum(p)) return { value: Number(p) };
  if (typeof p === 'string') return toItem(p);
  return { ...p, ...(p.entities && { entities: p.entities.map(toItem) }) };
};

export const normalize = (config) => {
  const c = { ...config, graph: { ...config.graph } };
  KEYS.forEach((k) => {
    c[k] = toPoint(config[k]);
  });
  if (config.intervals) {
    c.intervals = config.intervals.map((i) => ({ ...i, entities: (i.entities || []).map(toItem) }));
  }
  return c;
};

/**
 * Bod, z jehož entity se bere konec rozsahu bound (min nebo max); undefined = platí nastavená hodnota. Aktuální hodnota dává
 * oba konce, start a cíl ten svůj, a když druhý z nich není entita, tak oba.
 */
export const RANGE_FROM = { min: ['start', 'target'], max: ['target', 'start'] };

export const rangeOwner = (c, bound) => {
  const [own, other] = RANGE_FROM[bound];
  const on = (k) =>
    flag(c[k].use_entity_range, undefined, false) && (k === 'current' ? !!c[k].entity : controlled(c[k]));
  return on('current') ? 'current' : on(own) ? own : !c[own].entity && on(other) ? other : undefined;
};

export const isKnown = (c, k) => !!c[k].entity || !isEmpty(c[k].value) || !!(k in RANGE_FROM && rangeOwner(c, k));

export const source = (p) => {
  if (p.entity) return { entity: p.entity, attribute: p.attribute };
  if (isTemplate(p.value)) return { template: p.value };
  return isNum(p.value) ? { number: Number(p.value) } : null;
};

/** Všechny šablony v konfiguraci: text šablony → místo prvního použití. */
export const templatesIn = (c) => {
  const found = new Map();
  const add = (item, keys, where) =>
    keys.forEach((key) => {
      if (isTemplate(item[key]) && !found.has(item[key])) found.set(item[key], [...where, key].join(', '));
    });
  const block = (b, where) => {
    add(b, TEMPLATE_KEYS, [where]);
    (b.entities || []).forEach((e, n) => add(e, TEMPLATE_KEYS, [where, `entities ${n + 1}`]));
  };
  add(c, COLOR_KEYS, []);
  add(c.graph, GRAPH_COLOR_KEYS, ['graph']);
  KEYS.forEach((k) => block(c[k], k));
  c.intervals.forEach((i) => block(i, intervalName(i)));
  return found;
};
