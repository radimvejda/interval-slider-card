import { heightOf } from '../config/height.js';
import { CARD_DEFAULTS } from '../config/options.js';
import { BAR_HEIGHT } from '../constants.js';
import { GRAPH } from '../graph/columns.js';
import { GAP } from '../layout/geometry.js';
import { flag } from '../utils.js';

/** Výška karty má v editoru jedno pole a druh, v konfiguraci má každý druh vlastní volbu. */
export const HEIGHT_KEYS = { fixed: 'height', max: 'max_height', min: 'min_height' };

export const heightMode = (c) => Object.keys(HEIGHT_KEYS).find((mode) => c[HEIGHT_KEYS[mode]]);

/** Nápověda pod výškou; section = karta je v sekci. */
export const heightHelp = (c, mode, t, section) => {
  const { height, limit, rows, fromLayout } = heightOf(c, section);
  const list = [];
  if (fromLayout) list.push(t.height_layout(rows, height), mode === 'fixed' ? t.height_unlock : t.height_bounds);
  else list.push(t.height_help[mode], ...(rows ? [t.height_rows(rows, height)] : []));
  if (limit) {
    const thickness = Number(c.bar_height);
    let bar = BAR_HEIGHT;
    if (thickness >= 20 && thickness <= 80) bar = thickness;
    else if (thickness >= 2 && thickness <= 8) bar = Math.max(16, 3 * thickness);
    const gap = Number(c.layer_gap ?? CARD_DEFAULTS.layer_gap);
    const bare = flag(c.no_background, undefined, false);
    const around = (bare ? 0 : 32) + (c.title ? (bare ? 45 : 49) : 0); // odsazení a nadpis
    const room = limit - around - bar - 2 * GAP;
    // kolik jednořádkových vrstev se vejde
    list.push(t.height_layers(Math.max(0, Math.floor((room + gap) / (GRAPH.LAYER + gap)))));
  }
  return list.join(' ');
};
