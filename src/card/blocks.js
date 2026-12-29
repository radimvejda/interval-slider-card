import { layerOf } from '../config/sanitize.js';
import { ACTIONS } from '../constants.js';
import { hasAction, loadHaElement } from '../ha/elements.js';
import { cssSize, el, flag, pickPos } from '../utils.js';

/**
 * Prvky popisků. Vrací funkce, které vytvoří blok bodu a blok intervalu; parent = kam patří (karta, nebo hodnoty z historie),
 * shield = zastaví události bloku, aby nespustily akci celé karty.
 */
export const blockBuilders = (card, shield) => {
  /** Řádek popisku: ikona, název a hodnota jedné entity. Akce mají jen řádky na kartě, v historii ne. */
  const makeRow = (cfg, node, parent) => {
    const actions = { ...cfg, tap_action: cfg.tap_action || (cfg.entity ? { action: 'more-info' } : undefined) };
    const clickable = ACTIONS.some((a) => hasAction(actions[a]));
    const row = el(clickable ? 'button' : 'div', 'row', node);
    if (cfg.entity) card.entityIds.add(cfg.entity);
    let icon;
    // vlastní barva řádku, jinak jeho volba barvy podle stavu, jinak barva pro celou kartu
    const iconColor = cfg.icon_color || (flag(cfg.state_color) === undefined ? card.config.icon_color : undefined);
    const byState = flag(cfg.state_color, card.config.state_color, true);
    if (flag(cfg.show_icon, card.config.show_icon, true) && cfg.icon !== false && (cfg.entity || cfg.icon)) {
      if (cfg.entity && (byState || iconColor)) {
        // state-badge barví ikonu stejně jako HA: podle motivu, stavu, baterie, barvy světla; zvolenou barvu dá jen aktivní entitě
        loadHaElement('state-badge');
        icon = el('state-badge', 'icon', row);
        icon.stateColor = byState; // starší verze HA
      } else {
        icon = el(cfg.entity ? 'ha-state-icon' : 'ha-icon', 'icon', row);
      }
    }
    let name;
    if (cfg.name || (cfg.entity && flag(cfg.show_name, card.config.show_name, false))) {
      name = el('span', 'name', row);
      if (cfg.name_font_size) name.style.fontSize = cssSize(cfg.name_font_size);
    }
    const value = el('span', 'value', row);
    if (cfg.font_size) value.style.fontSize = cssSize(cfg.font_size);
    if (cfg.font_weight) value.style.fontWeight = cfg.font_weight;
    if (clickable && parent === card.stage) card.bindActions(row, actions);
    return { cfg, value, icon, iconColor, byState, name };
  };

  const block = (caption, values, fontSize, parent = card.stage) => {
    const node = shield(el('div', 'block', parent));
    if (fontSize) node.style.fontSize = cssSize(fontSize);
    const captionNode = caption && el('div', 'caption', node);
    const rows = values.map((cfg) => makeRow(cfg, node, parent));
    return { node, rows, caption, captionNode };
  };

  const pointBlock = (key, parent) => {
    const {
      entities = [],
      label,
      label_position: labelAt,
      show_value: showValue,
      position,
      line_color: lc,
      block_font_size: fontSize,
      ...primary
    } = card.config[key];
    const main = flag(showValue, undefined, true);
    const inline = main && labelAt === 'inline' && label;
    const rows = [...(main ? [{ ...primary, primary: key, ...(inline && { name: label }) }] : []), ...entities];
    return {
      key,
      kind: 'point',
      lineColor: lc,
      position: pickPos(position, 'auto'),
      defaultSide: 'below',
      show: rows.length > 0,
      ...block(inline ? '' : label, rows, fontSize, parent),
    };
  };
  const spanBlock = (i, parent) => ({
    from: i.from,
    to: i.to,
    kind: 'span',
    lineColor: i.line_color,
    position: pickPos(i.position, 'auto'),
    defaultSide: 'above',
    layer: layerOf(i.layer),
    ...block(i.label, i.entities, i.block_font_size, parent),
  });

  return { pointBlock, spanBlock };
};
