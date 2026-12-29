export const isNum = (v) => v !== '' && v !== null && v !== undefined && !isNaN(Number(v));
export const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
export const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
export const percent = (v, d) => clamp(isNum(v) ? Number(v) : d, 0, 100);

/** Kraje úseku mezi startem a cílem; entity mohou být nastavené i obráceně, třeba z automatizace. */
export const ordered = ({ start, target }) =>
  start !== null && target !== null && start > target ? [target, start] : [start, target];

// šablona Jinja, vyhodnocuje ji Home Assistant
export const isTemplate = (v) => typeof v === 'string' && /{[{%]/.test(v);

// výsledek šablony může být i seznam nebo objekt
export const asText = (v) => {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.join(', ');
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};

// zapnuto/vypnuto: nastavení entity má přednost před nastavením karty
export const flag = (own, card, fallback) => {
  const v = own === undefined || own === '' || own === 'inherit' ? card : own;
  if (v === undefined || v === '' || v === 'inherit') return fallback;
  return !(v === false || v === 'no' || v === 'false');
};

export const compact = (o, defaults = {}) =>
  Object.fromEntries(Object.entries(o).filter(([k, v]) => !isEmpty(v) && !(k in defaults && defaults[k] === v)));

export const cssSize = (v) => (isNum(v) ? `${v}px` : v);
export const pickPos = (v, d) => (['above', 'below', 'auto'].includes(v) ? v : d);
export const SVG = 'http://www.w3.org/2000/svg';

export const el = (tag, cls, parent) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
};

// stejný text se nezapisuje, prohlížeč by kvůli němu znovu počítal rozměry
export const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

/** Číslo ve formátu, který má uživatel v profilu HA; ostatní volby (podle jazyka, bez oddělovačů) použijí jazyk. */
const NUMBER_LOCALES = {
  comma_decimal: 'en-US',
  decimal_comma: 'de',
  space_comma: 'cs',
  quote_decimal: 'de-CH',
  system: undefined,
};

const numberFormats = new Map(); // vytvoření formátu je pomalé, proto se pamatuje

export const formatNumber = (n, { language, number_format: format } = {}) => {
  const key = `${format} ${language}`;
  if (!numberFormats.has(key)) {
    numberFormats.set(
      key,
      new Intl.NumberFormat(format in NUMBER_LOCALES ? NUMBER_LOCALES[format] : language, {
        maximumFractionDigits: 2,
        useGrouping: format !== 'none',
      }),
    );
  }
  return numberFormats.get(key).format(n);
};
