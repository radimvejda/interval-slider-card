import { SLIDER_COLORS, SLIDER_FILL, color, ownColor } from '../colors.js';
import { GRAPH_DEFAULTS } from '../config/options.js';
import { BAR_HEIGHT } from '../constants.js';
import { asText, cssSize, percent } from '../utils.js';

/**
 * Tvar posuvníku podle tloušťky: 2-8 px = úzký (úchyt 3x tloušťka), 20-80 px = široký (úchyt 2/3 tloušťky), jinak široký
 * podle motivu; hodnoty mimo rozsah se ignorují. Výchozí vzhled čte proměnné motivu HA (Tile slider / ha-slider).
 */
export const applyShape = (node, { bar_height: height, font_size: font }) => {
  const t = Number(height);
  const thin = t >= 2 && t <= 8;
  const wide = t >= 20 && t <= 80;
  Object.entries({
    '--rsc-box': thin
      ? `${Math.max(16, 3 * t)}px`
      : wide
        ? `${t}px`
        : `var(--control-slider-thickness, ${BAR_HEIGHT}px)`,
    '--rsc-track': thin ? `${t}px` : 'var(--rsc-box)',
    '--rsc-seg-radius': thin ? '9999px' : 'var(--ha-border-radius-md, 8px)',
    '--rsc-radius': thin ? '9999px' : 'var(--ha-card-features-border-radius, var(--ha-border-radius-lg, 12px))',
    '--rsc-bg': 'var(--control-slider-background, var(--disabled-color))',
    '--rsc-bg-opacity': 'var(--control-slider-background-opacity, 0.2)',
    ...(thin ? { '--rsc-hsize': `${3 * t}px` } : {}),
    ...(font ? { '--rsc-font': cssSize(font) } : {}),
  }).forEach(([k, v]) => node.style.setProperty(k, v));
  return thin ? t : 0;
};

/** Popisky, ikony a barvy; mohou být ze šablon, proto se nastavují při každé aktualizaci. */
export const paint = (card) => {
  const c = card.config;
  const value = (option) => card.templates.value(option);
  // výchozí barva jako slider v Tile kartě: barva ikon stavu a podklad z téže barvy s 20% krytím
  // nedostupná entita: posuvník zešedne jako v HA
  const down =
    ['start', 'current', 'target'].some((k) => card.isDown(card.sources[k])) &&
    'var(--state-unavailable-color, var(--disabled-color))';
  const cur = down || ownColor(value(c.current_color)) || SLIDER_FILL;
  const tgt = down || ownColor(value(c.target_color)) || cur;
  const graphFrom = value(c.graph.color_from) || GRAPH_DEFAULTS.color_from;
  // bez pozadí graf u posuvníku zprůhlední místo přechodu do barvy karty
  const fades = graphFrom === 'card-background' && card.cardNode.classList.contains('no-background');
  const graphTo = color(value(c.graph.color_to) || GRAPH_DEFAULTS.color_to);
  Object.entries({
    '--rsc-line': color(value(c.line_color)) || SLIDER_COLORS.expected,
    '--rsc-current': cur,
    '--rsc-start': cur,
    '--rsc-target': tgt,
    '--rsc-thumb': tgt,
    '--rsc-graph-from': fades ? graphTo : color(graphFrom),
    '--rsc-graph-from-opacity': fades ? 0 : 1,
    '--rsc-graph-to': graphTo,
    '--rsc-history-opacity': `${100 - percent(c.graph.history_transparency, GRAPH_DEFAULTS.history_transparency)}%`,
    // bez grafu zůstává pozadí popisků plné
    '--rsc-label-opacity': `${c.graph.intensity ? 100 - percent(c.graph.label_transparency, GRAPH_DEFAULTS.label_transparency) : 100}%`,
  }).forEach(([k, v]) => card.cardNode.style.setProperty(k, v));
  for (const b of [...card.points, ...card.intervals, ...(card.popup.view?.blocks || [])]) {
    b.lineTone = color(value(b.lineColor));
    if (b.captionNode) {
      b.captionNode.textContent = asText(value(b.caption));
      b.captionNode.hidden = !b.captionNode.textContent;
    }
    for (const { cfg, value: text, icon, iconColor, byState, name } of b.rows) {
      text.style.color = color(value(cfg.color)) || '';
      if (name) name.style.color = color(value(cfg.name_color)) || '';
      if (icon) {
        // prázdný výsledek šablony = ikona entity, false = bez ikony
        const own = value(cfg.icon);
        const badge = icon.localName === 'state-badge';
        const tone = color(value(iconColor));
        icon[badge ? 'overrideIcon' : 'icon'] = own || undefined;
        if (badge) icon.color = tone || (byState ? 'state' : 'none');
        else icon.style.color = tone || '';
        icon.style.display = own === false || !(own || cfg.entity) ? 'none' : '';
      }
    }
  }
};
