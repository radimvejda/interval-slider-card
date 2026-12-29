import { CARD_BACKGROUND, SLIDER_COLORS, color, colorText, tint } from '../colors.js';
import { RANGE_FROM, isKnown, rangeOwner } from '../config/normalize.js';
import { CARD_DEFAULTS, GRAPH_DEFAULTS } from '../config/options.js';
import { HANDLE_BOUND, LAYERS } from '../constants.js';
import { controlled, domainOf, hasRange } from '../ha/entities.js';
import { flag } from '../utils.js';

const sel = (name, selector) => ({ name, selector });
const options = (names) => Object.entries(names).map(([value, label]) => ({ value, label }));
const choice = (names) => ({ select: { mode: 'dropdown', options: options(names) } });

// standardní výběr barvy HA rozšířený o barvy slideru; vzorky odpovídají aktuálnímu nastavení karty
const colorSelector = (config, t) => {
  const pick = (v, fallback) => (v && !(v in SLIDER_COLORS) ? color(v) : fallback);
  const cur = pick(config.current_color, 'var(--state-icon-color)');
  const tgt = pick(config.target_color, cur);
  return {
    ui_color: {
      extra_options: [
        { value: 'fulfilled', label: t.colors.fulfilled, display_color: cur },
        { value: 'expected', label: t.colors.expected, display_color: tint(tgt) },
        { value: 'out-of-range', label: t.colors['out-of-range'], display_color: tint('var(--disabled-color)') },
        { value: 'card-background', label: t.colors['card-background'], display_color: CARD_BACKGROUND },
        ...['primary-text', 'secondary-text'].map((value) => ({
          value,
          label: t.colors[value],
          display_color: color(value),
        })),
      ],
    },
  };
};

// barva, která platí, dokud si uživatel nevybere jinou; výběr ji ukáže jako výchozí
const withDefault = ({ ui_color: picker }, value) => ({
  ui_color: { ...picker, default_color: value && colorText(value) },
});

// výchozí akce ukáže editor akcí jako zvolenou
const action = (byDefault) => ({ ui_action: { default_action: byDefault } });

// jako u vestavěných karet: podržení a dvojklik se přidávají tlačítkem
export const ACTIONS_TYPE = 'interval_slider_actions';

export const actionsSchema = ([tap, ...rest], remove) => [
  tap,
  { name: '', type: ACTIONS_TYPE, flatten: true, schema: rest, remove },
];
const actionFields = (tap) => ({
  tap_action: action(tap),
  hold_action: action('none'),
  double_tap_action: action('none'),
});

// atributy, které jen popisují entitu; ve výběru atributu nejsou a kvůli nim samotným se pole nezobrazí
const META_ATTRIBUTES = [
  'friendly_name',
  'icon',
  'entity_picture',
  'unit_of_measurement',
  'device_class',
  'state_class',
  'supported_features',
  'attribution',
  'assumed_state',
  'editable',
  'id',
  'restored',
  'hidden',
];

const ATTRIBUTE = { attribute: { hide_attributes: META_ATTRIBUTES } };

// co pole v okně intervalu potřebují vědět o jeho hranicích
export const INTERVAL_CONTEXT = { from: { other: 'to' }, to: { other: 'from' }, entities: { from: 'from', to: 'to' } };

const ATTRIBUTE_CONTEXT = { filter_entity: 'entity' };
export const hasAttributes = (st) => Object.keys(st?.attributes || {}).some((name) => !META_ATTRIBUTES.includes(name));
const BOOL = { boolean: {} };
const TEXT = { text: {} };
const PERCENT = { number: { mode: 'slider', min: 0, max: 100, step: 5, unit_of_measurement: '%' } };
export const MULTILINE = { text: { multiline: true } };
export const TEMPLATE_SELECTOR = 'interval_slider_template';
export const PAST_TEMPLATE = { [TEMPLATE_SELECTOR]: {} };

// volba, která při ostatním nastavení nemá žádný účinek, je v editoru skrytá; ve schématu zůstává, ať ha-form
// nepřestavuje pole za ní
const only = (active, field) => (active ? field : { ...field, visible: false });

// rozbalovací blok jako u bodů; flatten = hodnoty zůstávají na stejné úrovni konfigurace; blok bez viditelných voleb se skryje
export const group = (name, title, schema) =>
  only(
    schema.some((f) => f.visible !== false),
    { type: 'expandable', name, title, flatten: true, schema },
  );

// pole vedle sebe, v úzkém editoru pod sebou
const row = (name, schema) => ({ type: 'grid', name, flatten: true, column_min_width: '160px', schema });

export const makeSchema = (config, t, states, { graphSize, heightLocked }) => {
  const colors = colorSelector(config, t);
  const lineColors = withDefault(colors, config.line_color || CARD_DEFAULTS.line_color);
  const iconColors = withDefault(colors, config.icon_color);
  const textColors = withDefault(colors, 'primary-text');
  const TRI = choice({ inherit: t.inherit, yes: t.yes, no: t.no }); // „inherit“ převezme přepínač celé karty
  const positions = choice(t.positions);
  const layers = {
    select: {
      mode: 'dropdown',
      options: [
        { value: 'auto', label: t.positions.auto },
        ...Array.from({ length: LAYERS }, (_, i) => ({ value: `${i + 1}`, label: `${i + 1}` })),
      ],
    },
  };
  const endpoint = [{ [POINT_SELECTOR]: { options: options(t.points) } }, { required: true }];
  // pole v seznamech ha-form nepopisuje přes computeLabel, popisek proto dostanou přímo
  const fields = (names, defs) =>
    Object.fromEntries(
      Object.entries(defs).map(([key, [selector, extra]]) => [
        key,
        { label: names[key] || t.labels[key], selector, ...extra },
      ]),
    );
  const filled = (field) => ({ field, operator: 'exists' });
  const empty = (field) => ({ field, operator: 'not_exists' });
  const iconShown = {
    field: 'show_icon',
    operator: 'in',
    value: flag(config.show_icon, undefined, true) ? ['yes', 'inherit'] : ['yes'],
  };
  const past = !!config.graph.intensity && flag(config.graph.history_popup, undefined, false);
  const pastSpans = past && flag(config.graph.history_intervals, undefined, false);
  // history = šablony se počítají i zpětně, u intervalů jen když u aktuální hodnoty začínají nebo končí
  const items = (history) => ({
    [LIST_SELECTOR]: {
      history,
      actions: t.groups.actions,
      remove: t.remove,
      multiple: true,
      label_field: 'entity',
      description_field: 'name',
      fields: fields(t.entry_labels, {
        entity: [{ entity: {} }],
        attribute: [ATTRIBUTE, { context: ATTRIBUTE_CONTEXT, visible: filled('entity') }],
        value: [MULTILINE, { description: t.value_help.entry }],
        color: [textColors],
        font_size: [TEXT],
        name: [TEXT],
        show_name: [TRI, { default: 'inherit', visible: [filled('entity'), empty('name')] }],
        show_icon: [TRI, { default: 'inherit' }],
        icon: [{ icon: {} }, { visible: iconShown }],
        icon_color: [iconColors, { visible: iconShown, description: t.helpers.icon_color }],
        state_color: [TRI, { default: 'inherit', visible: [iconShown, filled('entity'), empty('icon_color')] }],
        ...Object.fromEntries(Object.entries(actionFields('more-info')).map(([name, selector]) => [name, [selector]])),
      }),
    },
  });
  const actions = (name, title, tap) =>
    group(
      name,
      title,
      actionsSchema(
        Object.entries(actionFields(tap)).map(([key, selector]) => sel(key, selector)),
        t.remove,
      ),
    );
  const known = (name) => isKnown(config, name);
  const handleOn = (name) => {
    const p = config[name];
    return known(HANDLE_BOUND[name]) && controlled(p) && flag(p.show_handle, undefined, true);
  };
  const section = (name, title, { handle = false } = {}) => {
    // konec rozsahu převzatý z entity: hodnota je vidět, ale nejde měnit
    const taken = name in RANGE_FROM && !!rangeOwner(config, name);
    const owner = taken && states[config[rangeOwner(config, name)].entity];
    const own = (field) => (taken ? { ...field, disabled: true, help: undefined } : field);
    const p = taken ? { ...config[name], entity: undefined } : config[name];
    const exists = known(name);
    const main = exists && flag(p.show_value, undefined, true);
    const shown = main || (exists && !!p.entities?.length);
    const icon = main && flag(p.show_icon, config.show_icon, true);
    const inline = main && !!p.label && p.label_position === 'inline';
    const canControl = handle && controlled(p);
    // rozsah bere buď aktuální hodnota (oba konce), nebo start a cíl; zapnutou volbu jde vždy vypnout
    const takes = (k) => flag(config[k].use_entity_range, undefined, false);
    const rangeOffered =
      (canControl || (name === 'current' && !!p.entity)) && (takes(name) || hasRange(states[p.entity]));
    const blockers = (name !== 'current' ? ['current'] : takes(name) ? [] : ['start', 'target']).filter(
      (k) => takes(k) && config[k].entity,
    );
    return {
      type: 'expandable',
      name,
      title,
      schema: [
        {
          ...own(sel('entity', { entity: {} })),
          help: taken
            ? t.range_from(
                owner?.attributes.friendly_name || config[rangeOwner(config, name)].entity,
                t.points[rangeOwner(config, name)],
              )
            : handle
              ? t.controls_help
              : undefined,
        },
        only(p.entity && (p.attribute || hasAttributes(states[p.entity])), {
          ...sel('attribute', ATTRIBUTE),
          context: ATTRIBUTE_CONTEXT,
        }),
        own(sel('value', past && name === 'current' && main ? PAST_TEMPLATE : MULTILINE)),
        ...(t.range_help[name]
          ? [
              only(rangeOffered, {
                ...sel('use_entity_range', BOOL),
                disabled: blockers.length > 0 && !takes(name),
                help: blockers.length
                  ? t.range_blocked(blockers.map((k) => t.points[k]).join(', '))
                  : t.range_help[name],
              }),
            ]
          : []),
        only(exists, sel('show_value', BOOL)),
        ...(handle
          ? [
              only(canControl, {
                ...sel('show_handle', BOOL),
                help: known(HANDLE_BOUND[name]) ? undefined : t.handle_needs(t.points[HANDLE_BOUND[name]]),
              }),
              only(handleOn(name) && known('current'), sel('current_limit', choice(t.limits))),
            ]
          : []),
        only(shown, sel('position', positions)),
        group('label_group', t.groups.label, [
          only(shown, sel('label', TEXT)),
          only(main && p.label, sel('label_position', choice(t.label_positions))),
          only(main && p.entity && !inline && !p.name, sel('show_name', TRI)),
        ]),
        group('icon_group', t.groups.icon, [
          only(main && (p.entity || p.icon), sel('show_icon', TRI)),
          only(icon, sel('icon', { icon: {} })),
          only(icon && (p.entity || p.icon), sel('icon_color', iconColors)),
          only(icon && p.entity && !p.icon_color, sel('state_color', TRI)),
        ]),
        group('style_group', t.groups.style, [
          only(shown, sel('block_font_size', TEXT)),
          only(main, sel('color', textColors)),
          only(shown, sel('line_color', lineColors)),
        ]),
        actions('actions_group', t.groups.actions, 'more-info'),
        only(exists, sel('entities', items(past && name === 'current'))),
      ],
    };
  };
  const graph = { ...GRAPH_DEFAULTS, ...config.graph };
  const on = !!graph.intensity;
  const timed = on && graph.axis === 'time';
  const session = timed && graph.time_range === 'session';
  return [
    sel('title', TEXT),
    group('slider_group', t.groups.slider, [
      sel('bar_height', { number: { mode: 'box', min: 2, max: 80, step: 1, unit_of_measurement: 'px' } }),
      sel('current_color', { ui_color: {} }),
      only(known('target'), sel('target_color', withDefault({ ui_color: {} }, config.current_color))),
      only(
        ['start', 'target'].some((k) => handleOn(k) && domainOf(config[k].entity) !== 'fan'),
        sel('step', { number: { mode: 'box', min: 0.001, step: 'any' } }),
      ),
    ]),
    {
      ...group('points_group', t.groups.points, [
        section('min', t.points.min),
        section('start', t.points.start, { handle: true }),
        section('current', t.groups.current),
        section('target', t.points.target, { handle: true }),
        section('max', t.points.max),
      ]),
      expanded: true,
    },
    group('intervals_group', t.groups.intervals, [
      sel('intervals', {
        object: {
          multiple: true,
          reorder: false, // pořadí určují body
          label_field: 'from',
          description_field: 'to',
          fields: fields(t.interval_labels, {
            from: endpoint,
            to: endpoint,
            label: [TEXT],
            position: [positions, { default: 'auto' }],
            layer: [layers, { default: 'auto', description: t.helpers.layer }],
            line_color: [lineColors],
            block_font_size: [TEXT],
            entities: [items(pastSpans)],
          }),
        },
      }),
    ]),
    {
      type: 'expandable',
      name: 'graph',
      title: t.groups.graph,
      schema: [
        sel('intensity', { entity: {} }),
        only(on, sel('chart_type', choice(t.chart_types))),
        only(
          on,
          sel('axis', {
            select: {
              mode: 'box',
              box_max_columns: 1,
              options: options(t.axes).map((o) => ({ ...o, description: t.axes_help[o.value] })),
            },
          }),
        ),
        only(
          timed,
          row('range_row', [
            sel('time_range', choice(t.time_ranges)),
            only(
              !session,
              sel('hours_to_show', { number: { mode: 'box', min: 1, step: 1, unit_of_measurement: 'h' } }),
            ),
          ]),
        ),
        only(
          on && (session || !timed),
          row('session_row', [sel('start_time', { entity: {} }), only(session, sel('end_time', { entity: {} }))]),
        ),
        only(on, sel('overlap', choice(t.overlaps))),
        only(on && graph.overlap !== 'none', sel('label_transparency', PERCENT)),
        only(on, sel('history_popup', BOOL)),
        only(on && graph.history_popup, sel('history_intervals', BOOL)),
        only(on && graph.history_popup, sel('history_transparency', PERCENT)),
        only(on, sel('color_from', colors)),
        only(on, sel('color_to', colors)),
        only(on, sel('transparency', PERCENT)),
        only(
          on,
          group('size_group', t.groups.graph_size, [
            only(timed, sel('width', choice(t.widths))),
            only(graphSize !== null, sel('graph_notice', { [NOTICE_SELECTOR]: { text: t.graph_too_high(graphSize) } })),
            sel('max_height', { number: { mode: 'box', min: 0, step: 1, unit_of_measurement: 'px' } }),
            sel('max_layers', { number: { mode: 'box', min: 0, step: 1 } }),
            only(
              graph.chart_type === 'bar',
              sel('bar_gap', { number: { mode: 'box', min: 0, step: 1, unit_of_measurement: 'px' } }),
            ),
          ]),
        ),
      ],
    },
    group('look_group', t.groups.look, [
      sel('theme', { theme: {} }),
      sel('no_background', BOOL),
      { ...sel('show_icon', BOOL), label: t.card_labels.show_icon, help: t.card_help },
      { ...sel('icon_color', colors), label: t.card_labels.icon_color },
      only(!config.icon_color, sel('state_color', BOOL)),
      { ...sel('show_name', BOOL), label: t.card_labels.show_name, help: t.card_help },
      sel('font_size', TEXT),
      sel('line_color', colors),
      sel('short_stems', BOOL),
      sel('layer_gap', { number: { mode: 'box', min: 0, step: 'any' } }),
      row('height_row', [
        {
          ...sel('height_value', { number: { mode: 'box', min: 0, step: 1, unit_of_measurement: 'px' } }),
          disabled: heightLocked,
        },
        { ...sel('height_mode', choice(t.height_modes)), disabled: heightLocked },
      ]),
    ]),
    actions('card_actions_group', t.groups.card_actions, 'none'),
  ];
};

/** Seznam entit; do okna položky doplní, co seznam HA nepředává: podmínky zobrazení polí, vazby mezi nimi a skupinu akcí. */
export const LIST_SELECTOR = 'interval_slider_list';

/** Výběr hranice intervalu; hodnotu druhé hranice dostane v context a nenabízí ji. */
export const POINT_SELECTOR = 'interval_slider_point';

/** Upozornění mezi poli formuláře. */
export const NOTICE_SELECTOR = 'interval_slider_notice';
