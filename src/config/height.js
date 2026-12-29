import { clamp } from '../utils.js';

const rowSize = () => {
  const css = getComputedStyle(document.documentElement);
  const read = (name, fallback) => parseFloat(css.getPropertyValue(name)) || fallback;
  return { row: read('--ha-section-grid-row-height', 56), gap: read('--ha-section-grid-row-gap', 8) };
};

const rowsToPx = (rows) => {
  const { row, gap } = rowSize();
  return rows * (row + gap) - gap;
};

/** Počet řádků, které karta podle výšky v pixelech navrhne HA: pevná výška jako výchozí hodnotu, minimum a maximum jako meze. */
export const gridRows = ({ height, min_height: min, max_height: max }) => {
  const { row, gap } = rowSize();
  const rows = (px, fn) => Math.max(1, fn((Number(px) + gap) / (row + gap)));
  if (Number(height)) return { rows: rows(height, Math.round) };
  const least = Number(min) ? rows(min, Math.ceil) : undefined;
  const most = Number(max) ? Math.max(least || 1, rows(max, Math.floor)) : undefined;
  return { ...(least && { min_rows: least }), ...(most && { max_rows: most }) };
};

/**
 * Výška, kterou karta dodrží: height = přesná, limit = nejvyšší možná (0 = podle obsahu). V sekci rozhoduje počet řádků
 * nastavený v Rozvržení (fromLayout), bez něj řádky odpovídající pevné výšce; „auto“ v Rozvržení nechá platit pixely.
 */
export const heightOf = (c, section) => {
  const own = gridRows(c);
  const set = c.grid_options?.rows;
  const rows = section ? (set ?? own.rows) : undefined;
  if (typeof rows === 'number') {
    const n = clamp(rows, own.min_rows ?? 1, own.max_rows ?? Infinity);
    return { height: rowsToPx(n), limit: rowsToPx(n), rows: n, fromLayout: typeof set === 'number' };
  }
  return { height: Number(c.height) || 0, limit: Number(c.height) || Number(c.max_height) || 0 };
};
