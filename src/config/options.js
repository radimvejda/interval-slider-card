import { ACTIONS, KEYS } from '../constants.js';

export const ENTRY_KEYS = [
  'entity',
  'value',
  'name',
  'attribute',
  'icon',
  'show_icon',
  'icon_color',
  'state_color',
  'show_name',
  'font_size',
  'font_weight',
  'color',
  'name_font_size',
  'name_color',
  ...ACTIONS,
];

export const POINT_KEYS = [
  ...ENTRY_KEYS,
  'label',
  'label_position',
  'show_value',
  'show_handle',
  'use_entity_range',
  'current_limit',
  'block_font_size',
  'line_color',
  'position',
  'entities',
];

export const INTERVAL_KEYS = ['from', 'to', 'label', 'line_color', 'block_font_size', 'position', 'layer', 'entities'];

export const GRAPH_KEYS = [
  'intensity',
  'chart_type',
  'axis',
  'time_range',
  'hours_to_show',
  'start_time',
  'end_time',
  'width',
  'color_from',
  'color_to',
  'transparency',
  'overlap',
  'label_transparency',
  'max_height',
  'max_layers',
  'bar_gap',
  'history_popup',
  'history_intervals',
  'history_transparency',
];

export const CARD_KEYS = [
  'title',
  ...KEYS,
  'intervals',
  'graph',
  'step',
  'bar_height',
  'current_color',
  'target_color',
  'line_color',
  'font_size',
  'layer_gap',
  'short_stems',
  'icon_color',
  'state_color',
  'show_icon',
  'show_name',
  'theme',
  'no_background',
  'height',
  'min_height',
  'max_height',
  ...ACTIONS,
];

// volby, které mají smysl jen u některých bodů
export const ONLY_AT = {
  show_handle: ['start', 'target'],
  current_limit: ['start', 'target'],
  use_entity_range: ['start', 'current', 'target'],
};

// volby, které do konfigurace karet přidává sám Home Assistant
export const HA_KEYS = [
  'type',
  'view_layout',
  'layout_options',
  'grid_options',
  'visibility',
  'card_mod',
  'disabled',
  'metadata',
];

export const ENUMS = {
  position: ['above', 'below', 'auto'],
  current_limit: ['none', 'min', 'max'],
  label_position: ['above', 'inline'],
  chart_type: ['bar', 'line'],
  overlap: ['none', 'tips', 'full'],
  axis: ['value', 'time'],
  time_range: ['session', 'hours'],
  width: ['position', 'full'],
};

export const CARD_DEFAULTS = {
  show_name: false,
  show_icon: true,
  state_color: true,
  line_color: 'expected',
  layer_gap: 8,
};

// výchozí hodnoty, které se do konfigurace nezapisují
export const POINT_DEFAULTS = {
  position: 'auto',
  show_value: true,
  show_handle: true,
  use_entity_range: false,
  current_limit: 'none',
  label_position: 'above',
  show_name: 'inherit',
  show_icon: 'inherit',
  state_color: 'inherit',
};

export const ENTRY_DEFAULTS = { show_name: 'inherit', show_icon: 'inherit', state_color: 'inherit' };
export const INTERVAL_DEFAULTS = { position: 'auto', layer: 'auto' };

export const GRAPH_DEFAULTS = {
  chart_type: 'bar',
  color_from: 'card-background',
  color_to: 'fulfilled',
  transparency: 0,
  overlap: 'tips',
  label_transparency: 50,
  bar_gap: 2,
  hours_to_show: 24,
  axis: 'time',
  time_range: 'session',
  width: 'position',
  history_popup: false,
  history_intervals: false,
  history_transparency: 85,
};

// volby, ve kterých karta vyhodnocuje šablony
export const COLOR_KEYS = ['current_color', 'target_color', 'line_color', 'icon_color'];

export const GRAPH_COLOR_KEYS = ['color_from', 'color_to'];
export const EDITOR_COLORS = [...COLOR_KEYS, ...GRAPH_COLOR_KEYS, 'color'];
export const TEMPLATE_KEYS = ['value', 'name', 'label', 'icon', 'icon_color', 'color', 'name_color', 'line_color'];
