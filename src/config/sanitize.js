import { CARD_KEYS, ENTRY_KEYS, ENUMS, GRAPH_KEYS, HA_KEYS, INTERVAL_KEYS, ONLY_AT, POINT_KEYS } from './options.js';
import { KEYS, LAYERS } from '../constants.js';
import { intervalName } from '../strings/index.js';
import { isEmpty } from '../utils.js';

// vzdálenost dvou slov včetně prohození sousedních písmen
const distance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
};

// opraví se jen jednoznačný překlep o jeden znak; cokoli vzdálenějšího by mohlo znamenat něco jiného
const closest = (word, list) => {
  const w = String(word).trim().toLowerCase().replace(/[-\s]/g, '_');
  if (list.includes(w)) return w;
  const near = list.filter((c) => distance(w, c) <= 1);
  return near.length === 1 ? near[0] : undefined;
};

export const layerOf = (v) => (Number.isInteger(Number(v)) && v >= 1 && v <= LAYERS ? Number(v) : 0); // 0 = vybere karta

// nálezy jsou data, přeloží se až při zobrazení (při setConfig ještě není znám jazyk)
// neznámé volby i hodnoty v konfiguraci zůstávají (uložení v editoru je nesmaže), karta je nepoužije
export const sanitize = (config) => {
  const notes = [];
  const unknown = [];
  const report = (list, where, text, ...args) => list.push({ where, text, args });
  const fixValue = (value, allowed, where) => {
    if (value === undefined || allowed.includes(value)) return value;
    const best = closest(value, allowed);
    if (best) report(notes, where, 'value_fixed', value, best);
    else report(unknown, where, 'value_unknown', value);
    return best ?? value;
  };
  const fix = (obj, known, where) => {
    const out = {};
    for (const [key, value] of Object.entries(obj)) {
      const best = known.includes(key) ? key : closest(key, known);
      if (best === key) {
        out[key] = value;
      } else if (best && !(best in obj)) {
        out[best] = value;
        report(notes, where, 'key_fixed', key, best);
      } else {
        out[key] = value;
        report(unknown, where, 'key_unknown', key);
      }
    }
    for (const [key, allowed] of Object.entries(ENUMS)) {
      if (key in out && known.includes(key)) out[key] = fixValue(out[key], allowed, `${where}, ${key}`);
    }
    return out;
  };
  const entries = (list, where) => list.map((e) => (e && typeof e === 'object' ? fix(e, ENTRY_KEYS, where) : e));
  const point = (p, where) => {
    if (!p || typeof p !== 'object') return p;
    const out = fix(p, POINT_KEYS, where);
    for (const key of Object.keys(ONLY_AT).filter((x) => x in out && !ONLY_AT[x].includes(where)))
      report(unknown, where, 'key_not_here', key);
    if (out.entities) out.entities = entries(out.entities, `${where}, entities`);
    return out;
  };

  const out = fix(config, [...CARD_KEYS, ...HA_KEYS], '');
  KEYS.forEach((k) => {
    if (k in out) out[k] = point(out[k], k);
  });
  if (out.graph) out.graph = fix(out.graph, GRAPH_KEYS, 'graph');
  if (Array.isArray(out.intervals)) {
    out.intervals = out.intervals.map((raw) => {
      const where = intervalName(raw);
      const i = fix(raw, INTERVAL_KEYS, where);
      if ('from' in i) i.from = fixValue(i.from, KEYS, `${where}, from`);
      if ('to' in i) i.to = fixValue(i.to, KEYS, `${where}, to`);
      if (!isEmpty(i.layer) && i.layer !== 'auto' && !layerOf(i.layer))
        report(unknown, `${where}, layer`, 'value_unknown', i.layer);
      if (i.entities) i.entities = entries(i.entities, `${where}, entities`);
      return i;
    });
  }
  return { config: out, notes, unknown };
};
