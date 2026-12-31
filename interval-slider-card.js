/**
 * Interval slider (interval-slider-card): slider s body min / start / current / target / max
 * a s popisky bodů a intervalů.
 *
 * Copyright (C) 2026 radimvejda
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
const KEYS = ['min', 'start', 'current', 'target', 'max'];

// úchyt bodu potřebuje nastavený konec rozsahu na své straně, jinak se vypne
const HANDLE_BOUND = { start: 'min', target: 'max' };

const LAYERS = 5; // kolik vrstev jde intervalu určit
const INSET = 12;
const BAR_HEIGHT = 42; // výška ovládacích prvků v kartě Tile
const ACTIONS = ['tap_action', 'hold_action', 'double_tap_action'];

const isNum = (v) => v !== '' && v !== null && v !== undefined && !isNaN(Number(v));
const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const percent = (v, d) => clamp(isNum(v) ? Number(v) : d, 0, 100);

/** Kraje úseku mezi startem a cílem; entity mohou být nastavené i obráceně, třeba z automatizace. */
const ordered = ({ start, target }) =>
  start !== null && target !== null && start > target ? [target, start] : [start, target];

// šablona Jinja, vyhodnocuje ji Home Assistant
const isTemplate = (v) => typeof v === 'string' && /{[{%]/.test(v);

// výsledek šablony může být i seznam nebo objekt
const asText = (v) => {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.join(', ');
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};

// zapnuto/vypnuto: nastavení entity má přednost před nastavením karty
const flag = (own, card, fallback) => {
  const v = own === undefined || own === '' || own === 'inherit' ? card : own;
  if (v === undefined || v === '' || v === 'inherit') return fallback;
  return !(v === false || v === 'no' || v === 'false');
};

const compact = (o, defaults = {}) =>
  Object.fromEntries(Object.entries(o).filter(([k, v]) => !isEmpty(v) && !(k in defaults && defaults[k] === v)));

const cssSize = (v) => (isNum(v) ? `${v}px` : v);
const pickPos = (v, d) => (['above', 'below', 'auto'].includes(v) ? v : d);
const SVG = 'http://www.w3.org/2000/svg';

const el = (tag, cls, parent) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
};

// stejný text se nezapisuje, prohlížeč by kvůli němu znovu počítal rozměry
const setText = (node, text) => {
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

const formatNumber = (n, { language, number_format: format } = {}) => {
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

// entity, které umí úchyt ovládat: služba, její parametr a atribut s hodnotou (jinak je hodnota ve stavu)
const CONTROLS = {
  number: ['number.set_value', 'value'],
  input_number: ['input_number.set_value', 'value'],
  climate: ['climate.set_temperature', 'temperature', 'temperature'],
  fan: ['fan.set_percentage', 'percentage', 'percentage'],
  cover: ['cover.set_cover_position', 'position', 'current_position'],
  valve: ['valve.set_valve_position', 'position', 'current_position'],
  humidifier: ['humidifier.set_humidity', 'humidity', 'humidity'],
  water_heater: ['water_heater.set_temperature', 'temperature', 'temperature'],
};

const domainOf = (entity) => entity.split('.')[0];
const controlled = (p) => !!p.entity && domainOf(p.entity) in CONTROLS;
const isPercentage = (entity) => ['fan', 'cover', 'valve'].includes(domainOf(entity));

/** Rozsah entity z jejích atributů; ventilátor, roleta a ventil mají v HA vždy procenta. */
const entityRange = (entity, a = {}) => {
  const [min, max] = isPercentage(entity)
    ? [0, 100]
    : [a.min ?? a.min_temp ?? a.min_humidity, a.max ?? a.max_temp ?? a.max_humidity];
  return { min: isNum(min) ? Number(min) : null, max: isNum(max) ? Number(max) : null };
};

const hasRange = (st) =>
  !!st && Object.values(entityRange(st.entity_id, st.attributes)).every((x) => x !== null);
const isDown = (st) => ['unavailable', 'unknown'].includes(st?.state);

/** Texty karty a editoru: čeština. */
const cs = {
  description: 'Posuvník s body (min, start, aktuální, cíl, max) a intervaly, u kterých se zobrazují hodnoty',
  entity_not_found: 'Entita nenalezena',
  not_numeric: (id, state) => `${id}: nemá číselnou hodnotu (${state})`,
  template_failed: 'Chyba šablony',
  template_error: (where, error) => `Chyba šablony (${where}): ${error}`,
  bad_range: (max, min) => `Max (${max}) musí být větší než min (${min}), ovládání je vypnuté.`,
  handle_off: (point, bound) =>
    `Úchyt bodu ${point} je vypnutý, protože není nastaveno ${bound}. Nastavte ${bound}, nebo u bodu ${point} vypněte „Zobrazit úchyt“.`,
  handle_needs: (bound) => `Vyžaduje nastavené ${bound}.`,
  graph_current: 'Graf průběhu potřebuje u aktuální hodnoty entitu.',
  graph_no_time: (option, state) => `Graf průběhu, „${option}“: hodnota není čas ani doba (${state}).`,
  graph_no_history: (id) => `Graf průběhu nemá historii entity ${id}. Zkontrolujte, zda ji ukládá recorder.`,
  graph_failed: (error) => `Historii pro graf průběhu se nepodařilo načíst: ${error}`,
  start_value: 'Počáteční hodnota',
  target_value: 'Cílová hodnota',
  card: 'Karta',
  value_fixed: (value, best) => `hodnota „${value}“ opravena na „${best}“`,
  value_unknown: (value) => `hodnota „${value}“`,
  key_fixed: (key, best) => `„${key}“ opraveno na „${best}“`,
  key_unknown: (key) => `„${key}“`,
  key_not_here: (key) => `„${key}“ (u tohoto bodu se nepoužívá)`,
  config_fixed: (list) =>
    `Karta použila opravené volby, uložená konfigurace se nezměnila: ${list}. Opravíte ji v editoru karty.`,
  config_ignored: (list) => `Neznámé volby, karta je ignoruje: ${list}.`,
  editor_fixed: (list) =>
    `Překlepy v konfiguraci: ${list}. Opraví se s další změnou, nebo hned tlačítkem. Potom kartu uložte.`,
  fix: 'Opravit',
  thickness_removed: (px) =>
    `Tloušťka ${px} px je mimo rozsah (úzký posuvník 2–8 px, široký 20–80 px), proto byla smazána.`,
  height_help: {
    fixed: 'Vždy tato výška. Popisky se zkracují a skrývají, aby se vešly.',
    min: 'Karta může být vyšší. Díky minimu okolní karty neposkakují.',
    max: 'Karta může být nižší. Popisky se zkracují a skrývají, aby se vešly.',
  },
  height_layout: (rows, px) => `Výšku určuje záložka Rozvržení, počet řádků: ${rows} (${px} px).`,
  height_unlock: 'Změníte ji tam. Když tam zvolíte výšku podle obsahu, půjde nastavit tady.',
  height_bounds: 'Hodnota tady jen omezuje počet řádků.',
  height_rows: (rows, px) => `V sekci tomu odpovídá počet řádků: ${rows} (${px} px).`,
  height_modes: { fixed: 'Pevná', min: 'Minimální', max: 'Maximální' },
  graph_too_high: (px) => `Graf se do výšky karty nevejde. Vedle popisků na něj zbývá ${px} px.`,
  range_from: (name, point) => `Použije se limit entity ${name} (${point}).`,
  remove: 'Odebrat',
  range_blocked: (points) => `Blokuje to „Použít rozsah entity“ u bodu: ${points}.`,
  height_layers: (n) => `Vejde se nejvýše ${n} jednořádkových vrstev popisků (nad a pod posuvníkem dohromady).`,
  inherit: 'Podle karty',
  yes: 'Ano',
  no: 'Ne',
  colors: {
    fulfilled: 'Splněno (vyplněná část)',
    expected: 'Očekávané (úsek k cíli)',
    'out-of-range': 'Mimo rozsah (podklad)',
    'card-background': 'Pozadí karty',
    'primary-text': 'Hlavní text',
    'secondary-text': 'Vedlejší text',
  },
  positions: { above: 'Nad posuvníkem', below: 'Pod posuvníkem', auto: 'Automaticky' },
  limits: { none: 'Bez omezení', min: 'Nesmí pod aktuální hodnotu', max: 'Nesmí nad aktuální hodnotu' },
  label_positions: { above: 'Nad hodnotou', inline: 'Vedle hodnoty' },
  chart_types: { bar: 'Sloupce', line: 'Spojnice' },
  axes: { time: 'Čas', value: 'Hodnota posuvníku' },
  axes_help: {
    time: 'Kdy a jak silně průběh běžel. Stejně široké sloupce znamenají stejnou dobu, jsou tedy vidět i pauzy.',
    value:
      'Jak silně průběh běžel, když byla hodnota na daném místě posuvníku. Graf končí u aktuální hodnoty. Pauzy nejsou vidět.',
  },
  time_ranges: { session: 'Od začátku do konce', hours: 'Poslední hodiny' },
  widths: { position: 'Od startu k cíli', full: 'Celý posuvník' },
  overlaps: { none: 'Bez překryvu', tips: 'S viditelnými špičkami grafu', full: 'S plným překryvem' },
  points: { min: 'Minimum', start: 'Start', current: 'Aktuální', target: 'Cíl', max: 'Maximum' },
  groups: {
    current: 'Aktuální hodnota',
    label: 'Název a popisek',
    icon: 'Ikona',
    style: 'Vzhled',
    actions: 'Akce',
    slider: 'Posuvník',
    points: 'Body',
    intervals: 'Intervaly',
    look: 'Vzhled karty',
    card_actions: 'Akce karty',
    graph: 'Graf průběhu',
    graph_size: 'Rozměry grafu',
  },
  labels: {
    title: 'Nadpis',
    value: 'Hodnota',
    entity: 'Entita',
    attribute: 'Atribut',
    label: 'Popisek',
    icon: 'Ikona',
    name: 'Název',
    show_icon: 'Zobrazit ikonu',
    show_value: 'Zobrazit hlavní hodnotu',
    show_handle: 'Zobrazit úchyt',
    use_entity_range: 'Použít rozsah entity',
    show_name: 'Zobrazit název entity',
    label_position: 'Umístění popisku',
    position: 'Umístění',
    layer: 'Vrstva',
    tap_action: 'Po klepnutí',
    hold_action: 'Po podržení',
    double_tap_action: 'Po dvojkliku',
    entities: 'Další entity',
    current_limit: 'Omezení vůči aktuální hodnotě',
    step: 'Krok',
    current_color: 'Barva vyplnění',
    target_color: 'Barva cílové části',
    bar_height: 'Tloušťka posuvníku',
    block_font_size: 'Velikost písma',
    font_size: 'Velikost písma',
    color: 'Barva textu hodnoty',
    line_color: 'Barva čar',
    short_stems: 'Krátké svislice (jen v rámci své vrstvy)',
    layer_gap: 'Min. mezera mezi vrstvami (px)',
    icon_color: 'Barva ikony',
    state_color: 'Barva ikon podle stavu',
    theme: 'Motiv',
    no_background: 'Bez rámování',
    height_value: 'Výška karty',
    height_mode: 'Druh výšky',
    intensity: 'Intenzita (výška sloupce)',
    start_time: 'Od',
    end_time: 'Do',
    axis: 'Vodorovná osa',
    time_range: 'Časový rozsah',
    width: 'Šířka grafu',
    chart_type: 'Typ grafu',
    color_from: 'Barva u posuvníku',
    color_to: 'Barva na konci',
    transparency: 'Průhlednost grafu',
    overlap: 'Popisky přes graf',
    label_transparency: 'Průhlednost pozadí popisků',
    max_height: 'Maximální výška',
    max_layers: 'Maximální výška ve vrstvách popisků',
    bar_gap: 'Mezera mezi sloupci',
    hours_to_show: 'Počet',
    history_popup: 'Hodnoty z historie',
    history_intervals: 'Intervaly v historii',
    history_transparency: 'Průhlednost karty v historii',
  },
  entry_labels: { font_size: 'Velikost písma hodnoty', state_color: 'Barva ikony podle stavu' },
  interval_labels: { from: 'Od', to: 'Do', entities: 'Entity' },
  controls_help: `Úchytem jde ovládat: ${Object.keys(CONTROLS).join(', ')}.`,
  card_labels: { show_icon: 'Zobrazit ikony', show_name: 'Zobrazit názvy entit', icon_color: 'Barva ikon' },
  card_help: 'Platí pro celou kartu. Bod nebo entita může mít vlastní nastavení.',
  range_help: {
    start: 'Z této entity se převezme minimum. Pokud cíl není entita, i maximum.',
    target: 'Z této entity se převezme maximum. Pokud start není entita, i minimum.',
    current: 'Z této entity se převezme minimum i maximum.',
  },
  value_help: {
    point: 'Číslo nebo šablona {{ … }}. U entity šablona mění jen zobrazený text.',
    entry: 'Text nebo šablona {{ … }}, zobrazí se místo hodnoty entity.',
  },
  past: {
    supported: 'Historie tuto šablonu podporuje, pokud HA ukládá historii použitých entit a atributů.',
    imports: 'Historie nemusí tuto šablonu podporovat celou: používá makra z jiného souboru.',
    missing: (names) => `Historie nepodporuje: ${names}.`,
    present: 'Tuto šablonu nejde zpětně spočítat.',
    all_states: 'states bez určené entity',
    tip: 'V historii se ukáže „–“. Pro historii použijte šablonový senzor (Nastavení → Zařízení a služby → Pomocníci).',
  },
  helpers: {
    no_background: 'Skryje pozadí, rámeček i odsazení karty, například v popupu.',
    bar_height:
      'Určuje i tvar posuvníku. 2–8 px: úzký posuvník s kulatým úchytem (3× tloušťka). 20–80 px: široký posuvník ' +
      's úchytem na polovinu výšky. Prázdné: široký podle motivu (jinak 42 px). Úzký posuvník v HA má 4 px.',
    current_color: 'Prázdné: výchozí barva posuvníku.',
    target_color: 'Prázdné: stejná jako vyplnění.',
    step: 'Prázdné: podle entity. Ventilátor má vždy vlastní krok.',
    font_size: 'Prázdné: podle motivu.',
    icon_color: 'Použije se místo barvy podle stavu. Neaktivní entity zůstanou v barvě motivu.',
    intensity: 'Graf ukazuje historii této entity, například výkon. Prázdné: bez grafu.',
    start_time: 'Čas začátku průběhu. Prázdné: najde se v historii za posledních 24 hodin.',
    end_time: 'Očekávaný konec. Prázdné: odhadne se z dosavadního průběhu.',
    layer:
      '1 je u posuvníku, spolu s body. Interval ve své vrstvě zůstane: když se do ní nevejde, text se zkrátí nebo se interval skryje.',
    width: 'Od startu k cíli: když průběh trvá déle, než se čekalo, graf pokračuje za cíl.',
    max_height: 'Prázdné: využije volné místo.',
    max_layers: 'Skutečná výška tolika vrstev popisků na straně grafu. Při vyplnění obou omezení platí to nižší.',
    transparency: '0 %: plně viditelný.',
    history_popup:
      'Po najetí nebo klepnutí do grafu se ukáže aktuální hodnota a její entity tak, jak byly v tu chvíli.',
    history_intervals: 'I intervaly, které u aktuální hodnoty začínají nebo končí.',
    history_transparency: 'Zbytek karty, když se ukazují hodnoty z historie. 0 %: plně viditelný.',
  },
};

/** Texty karty a editoru: angličtina, použije se i pro nepřeložené jazyky. */
const en = {
  description:
    'Slider with min, start, current, target and max points, plus labelled intervals that show entity values',
  entity_not_found: 'Entity not found',
  not_numeric: (id, state) => `${id}: value is not a number (${state})`,
  template_failed: 'Template error',
  template_error: (where, error) => `Template error (${where}): ${error}`,
  bad_range: (max, min) => `Max (${max}) must be greater than min (${min}). The handles are disabled.`,
  handle_off: (point, bound) =>
    `The ${point} handle is off because ${bound} is not set. Set ${bound}, or turn off "Show handle" for ${point}.`,
  handle_needs: (bound) => `Requires ${bound}.`,
  graph_current: 'The progress graph needs an entity in the current value.',
  graph_no_time: (option, state) => `Progress graph, “${option}”: the value is not a time or a duration (${state}).`,
  graph_no_history: (id) => `The progress graph has no history of ${id}. Check that the recorder stores it.`,
  graph_failed: (error) => `The history for the progress graph could not be loaded: ${error}`,
  start_value: 'Start value',
  target_value: 'Target value',
  card: 'Card',
  value_fixed: (value, best) => `value "${value}" corrected to "${best}"`,
  value_unknown: (value) => `value "${value}"`,
  key_fixed: (key, best) => `"${key}" corrected to "${best}"`,
  key_unknown: (key) => `"${key}"`,
  key_not_here: (key) => `"${key}" (not used at this point)`,
  config_fixed: (list) =>
    `The card uses corrected options, the saved configuration has not changed: ${list}. To correct it, open the card editor.`,
  config_ignored: (list) => `Unknown options, ignored by the card: ${list}.`,
  editor_fixed: (list) =>
    `Typos in the configuration: ${list}. They are corrected with the next change, or right away with the button. Then save the card.`,
  fix: 'Correct',
  thickness_removed: (px) =>
    `Thickness ${px} px is out of range (thin slider 2–8 px, wide 20–80 px), so it was removed.`,
  height_help: {
    fixed: 'Always this height. Labels are shortened and hidden to fit.',
    min: 'The card can be higher. A minimum keeps neighboring cards from jumping.',
    max: 'The card can be lower. Labels are shortened and hidden to fit.',
  },
  height_layout: (rows, px) => `The Layout tab sets the height: ${rows} rows (${px} px).`,
  height_unlock: 'Change it there, or select the height by content there to set it here.',
  height_bounds: 'The value here only limits the number of rows.',
  height_rows: (rows, px) => `In this section it is ${rows} rows (${px} px).`,
  height_modes: { fixed: 'Fixed', min: 'Minimum', max: 'Maximum' },
  graph_too_high: (px) => `The graph does not fit in the card height. Next to the labels, ${px} px is left for it.`,
  range_from: (name, point) => `The range of ${name} (${point}) is used.`,
  remove: 'Remove',
  range_blocked: (points) => `Blocked by “Use entity range” at: ${points}.`,
  height_layers: (n) => `Maximum single-line label layers that fit, above and below the slider combined: ${n}.`,
  inherit: 'Same as card',
  yes: 'Yes',
  no: 'No',
  colors: {
    fulfilled: 'Fulfilled (filled part)',
    expected: 'Expected (up to the target)',
    'out-of-range': 'Out of range (background)',
    'card-background': 'Card background',
    'primary-text': 'Primary text',
    'secondary-text': 'Secondary text',
  },
  positions: { above: 'Above the slider', below: 'Below the slider', auto: 'Automatic' },
  limits: { none: 'No limit', min: 'Not below the current value', max: 'Not above the current value' },
  label_positions: { above: 'Above the value', inline: 'Next to the value' },
  chart_types: { bar: 'Bars', line: 'Line' },
  axes: { time: 'Time', value: 'Slider value' },
  axes_help: {
    time: 'When it ran and how strongly. Bars of the same width cover the same time, so pauses are visible.',
    value:
      'How strongly it ran when the value was at that place of the slider. The graph ends at the current value. Pauses are not visible.',
  },
  time_ranges: { session: 'From start to end', hours: 'Last hours' },
  widths: { position: 'From start to target', full: 'Whole slider' },
  overlaps: { none: 'No overlap', tips: 'Bar tips stay visible', full: 'Full overlap' },
  points: { min: 'Minimum', start: 'Start', current: 'Current', target: 'Target', max: 'Maximum' },
  // rozbalovací bloky editoru
  groups: {
    current: 'Current value',
    label: 'Name and label',
    icon: 'Icon',
    style: 'Appearance',
    actions: 'Actions',
    slider: 'Slider',
    points: 'Points',
    intervals: 'Intervals',
    look: 'Card appearance',
    card_actions: 'Card actions',
    graph: 'Progress graph',
    graph_size: 'Graph size',
  },
  labels: {
    title: 'Title',
    value: 'Value',
    entity: 'Entity',
    attribute: 'Attribute',
    label: 'Label',
    icon: 'Icon',
    name: 'Name',
    show_icon: 'Show icon',
    show_value: 'Show main value',
    show_handle: 'Show handle',
    use_entity_range: 'Use entity range',
    show_name: 'Show entity name',
    label_position: 'Label position',
    position: 'Position',
    layer: 'Layer',
    tap_action: 'On tap',
    hold_action: 'On hold',
    double_tap_action: 'On double tap',
    entities: 'More entities',
    current_limit: 'Limit relative to the current value',
    step: 'Step',
    current_color: 'Fill color',
    target_color: 'Target part color',
    bar_height: 'Slider thickness',
    block_font_size: 'Font size',
    font_size: 'Font size',
    color: 'Value text color',
    line_color: 'Line color',
    short_stems: 'Short vertical lines (within their own layer)',
    layer_gap: 'Min. gap between layers (px)',
    icon_color: 'Icon color',
    state_color: 'Color icons by state',
    theme: 'Theme',
    no_background: 'No frame',
    height_value: 'Card height',
    height_mode: 'Height type',
    intensity: 'Intensity (bar height)',
    start_time: 'From',
    end_time: 'To',
    axis: 'Horizontal axis',
    time_range: 'Time range',
    width: 'Graph width',
    chart_type: 'Graph type',
    color_from: 'Color at the slider',
    color_to: 'Color at the top',
    transparency: 'Graph transparency',
    overlap: 'Labels over the graph',
    label_transparency: 'Label background transparency',
    max_height: 'Maximum height',
    max_layers: 'Maximum height in label layers',
    bar_gap: 'Gap between bars',
    hours_to_show: 'Count',
    history_popup: 'Values from history',
    history_intervals: 'Intervals in history',
    history_transparency: 'Card transparency in history',
  },
  // popisky, které se v seznamech entit a intervalů liší od společných
  entry_labels: { font_size: 'Value font size', state_color: 'Color icon by state' },
  interval_labels: { from: 'From', to: 'To', entities: 'Entities' },
  controls_help: `The handle can control: ${Object.keys(CONTROLS).join(', ')}.`,
  card_labels: { show_icon: 'Show icons', show_name: 'Show entity names', icon_color: 'Icon color' },
  card_help: 'For the whole card. A point or an entity can have its own setting.',
  range_help: {
    start: 'Minimum is taken from this entity. Maximum too, when the target is not an entity.',
    target: 'Maximum is taken from this entity. Minimum too, when the start is not an entity.',
    current: 'Minimum and Maximum are taken from this entity.',
  },
  value_help: {
    point: 'Number or template {{ … }}. With an entity, the template only changes the displayed text.',
    entry: 'Text or template {{ … }} shown instead of the entity value.',
  },
  past: {
    supported: 'History supports this template, when the recorder stores its entities and attributes.',
    imports: 'History may not support this template fully: it uses macros from another file.',
    missing: (names) => `History does not support: ${names}.`,
    present: 'This template cannot be calculated for the past.',
    all_states: 'states without an entity',
    tip: 'The history shows “–”. For the history, use a template sensor (Settings → Devices & services → Helpers).',
  },
  helpers: {
    no_background: 'Hides the background, border and padding of the card, for example in a pop-up.',
    bar_height:
      'Also sets the slider shape. 2–8 px: thin slider with a round handle (3× the thickness). 20–80 px: wide slider ' +
      'with a handle at half the height. Empty: wide, from the theme (otherwise 42 px). The thin slider in HA is 4 px.',
    current_color: 'Empty: default slider color.',
    target_color: 'Empty: same as the fill.',
    step: 'Empty: from the entity. A fan always uses its own step.',
    font_size: 'Empty: from the theme.',
    icon_color: 'Used instead of the color by state. Inactive entities keep the theme color.',
    intensity: 'The graph shows the history of this entity, for example the power. Empty: no graph.',
    start_time: 'Time when it started. Empty: found in the history of the last 24 hours.',
    end_time: 'Expected end. Empty: estimated from the progress so far.',
    layer:
      '1 is next to the slider, together with the points. The interval stays in its layer: its text is shortened or it is hidden when there is not enough room.',
    width: 'From start to target: when the progress takes longer than expected, the graph continues past the target.',
    max_height: 'Empty: uses the free space.',
    max_layers:
      'The real height of this many label layers on the side of the graph. With both limits set, the lower one applies.',
    transparency: '0 %: fully visible.',
    history_popup:
      'Pointing at the graph or tapping it shows the current value and its entities as they were at that time.',
    history_intervals: 'Also the intervals that begin or end at the current value.',
    history_transparency: 'The rest of the card while the values from history are shown. 0 %: fully visible.',
  },
};

const STRINGS = { en, cs };

const stringsFor = (language) => STRINGS[String(language).split('-')[0]] || STRINGS.en;

// interval v hlášeních; číslo by neodpovídalo pořadí v editoru
const intervalName = (i) => `Interval ${i?.from ?? '?'} → ${i?.to ?? '?'}`;

/** Nálezy z kontroly konfigurace jako text; where = místo v konfiguraci, prázdné = celá karta. */
const describe = (t, findings) =>
  findings.map(({ where, text, args }) => `${where || t.card}: ${t[text](...args)}`).join('; ');

/** Upozornění nahoře v kartě. */
class Alerts {
  constructor(card) {
    this.card = card;
  }

  /** Varování o entitách (jako u karet HA) a opravy v konfiguraci. */
  show() {
    const hass = this.card.hass;
    const t = this.card.texts;
    const missing = [...this.card.entityIds]
      .filter((id) => !hass.states[id])
      .map((id) => [
        'warning',
        hass.localize?.('ui.panel.lovelace.warning.entity_not_found', { entity: id }) || `${t.entity_not_found}: ${id}`,
      ]);
    const invalid = KEYS.map((k) => this.card.sources[k])
      .filter(
        (src) =>
          src?.entity &&
          !src.bound &&
          hass.states[src.entity] &&
          this.card.read(src) === null &&
          !this.card.isDown(src),
      )
      .map((src) => ['warning', t.not_numeric(src.entity, hass.states[src.entity].state)]);
    const failed = [...this.card.templates.used]
      .filter(([template]) => this.card.templates.results.get(template)?.error)
      .map(([template, where]) => [
        'warning',
        t.template_error(where, this.card.templates.results.get(template).error),
      ]);
    const templated = KEYS.filter((k) => this.card.sources[k]?.template).map((k) => [
      k,
      this.card.templates.results.get(this.card.sources[k].template),
    ]);
    const textual = templated
      .filter(([k, r]) => r && !r.error && this.card.read(this.card.sources[k]) === null)
      .map(([k, r]) => ['warning', t.not_numeric(k, asText(r.value))]);
    // opravy konfigurace v jednom upozornění; otevření editoru karty je zapíše
    const fixed = this.card.fixes.length ? [['info', t.config_fixed(describe(t, this.card.fixes))]] : [];
    const ignored = this.card.unknown.length ? [['warning', t.config_ignored(describe(t, this.card.unknown))]] : [];
    const { min, max } = this.card.values;
    // rozsah převzatý ze startu nebo cíle smí být nulový (start = cíl), nastavený min a max ne
    // dokud nejsou známé všechny body ze šablon, rozsah se nehodnotí
    const pending = templated.some(([, r]) => !r);
    const range =
      pending ||
      KEYS.some((k) => this.card.isDown(this.card.sources[k])) ||
      max > min ||
      (max === min && !(this.card.sources.min && this.card.sources.max))
        ? []
        : [['warning', t.bad_range(max, min)]];
    const handles = Object.entries(HANDLE_BOUND)
      .filter(
        ([k, bound]) => this.card.handles.enabled[k] && this.card.handles.controls[k].info && !this.card.sources[bound],
      )
      .map(([k, bound]) => ['warning', t.handle_off(t.points[k], t.points[bound])]);
    const list = [
      ...missing,
      ...invalid,
      ...failed,
      ...textual,
      ...range,
      ...handles,
      ...this.graphAlerts(),
      ...ignored,
      ...fixed,
    ];
    const key = JSON.stringify(list);
    if (key === this.shown) return;
    this.shown = key;
    this.box.textContent = '';
    for (const [type, text] of list) {
      const alert = el('ha-alert', '', this.box);
      alert.setAttribute('alert-type', type);
      alert.textContent = text;
    }
  }

  graphAlerts() {
    if (!this.card.config.graph.intensity) return [];
    const t = this.card.texts;
    const list = [];
    if (this.card.history.needsCurrent && !this.card.sources.current?.entity) list.push(t.graph_current);
    ['start_time', 'end_time']
      .filter((key) => this.card.history.time(key, 0) === null)
      .forEach((key) =>
        list.push(t.graph_no_time(t.labels[key], this.card.hass.states[this.card.config.graph[key]].state)),
      );
    if (this.card.history.data?.error) {
      list.push(t.graph_failed(this.card.history.data.error));
    } else if (this.card.history.data) {
      this.card.history
        .sources()
        .filter((s, i) => this.card.hass.states[s.entity] && !this.card.history.data.lists[i].length)
        .forEach((s) => list.push(t.graph_no_history(s.entity)));
    }
    return list.map((text) => ['warning', text]);
  }
}

// jako v ostatních kartách HA: název barvy motivu, hex / rgb(...) nebo pole [r, g, b]
const THEME_COLORS = new Set([
  'primary',
  'accent',
  'disabled',
  'primary-text',
  'secondary-text',
  'red',
  'pink',
  'purple',
  'deep-purple',
  'indigo',
  'blue',
  'light-blue',
  'cyan',
  'teal',
  'green',
  'light-green',
  'lime',
  'yellow',
  'amber',
  'orange',
  'deep-orange',
  'brown',
  'light-grey',
  'grey',
  'dark-grey',
  'blue-grey',
  'black',
  'white',
]);

// barvy, které používá sám slider; nabízejí se v editoru vedle standardních barev HA
const SLIDER_FILL = 'var(--control-slider-color, var(--state-icon-color, #44739e))';

// --rsc-surface nastavuje jen karta bez pozadí
const CARD_BACKGROUND = 'var(--rsc-surface, var(--ha-card-background, var(--card-background-color, #fff)))';
const tint = (c) =>
  `color-mix(in srgb, ${c} calc(var(--control-slider-background-opacity, .2) * 100%), ${CARD_BACKGROUND})`;

const SLIDER_COLORS = {
  fulfilled: 'var(--rsc-current)', // vyplněná část (start → aktuální)
  expected: tint('var(--rsc-target)'), // očekávaný úsek (aktuální → cíl)
  'out-of-range': tint('var(--rsc-bg)'), // mimo rozsah (podklad)
  'card-background': CARD_BACKGROUND,
};

// barva samotného slideru nemůže odkazovat sama na sebe
const ownColor = (c) => (c in SLIDER_COLORS ? undefined : color(c));

const colorText = (c) => (Array.isArray(c) ? `rgb(${c.join(',')})` : c);

const color = (value) => {
  const c = colorText(value);
  if (SLIDER_COLORS[c]) return SLIDER_COLORS[c];
  return THEME_COLORS.has(c) ? `var(--${c}-color, ${c})` : c;
};

const ENTRY_KEYS = [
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

const POINT_KEYS = [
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

const INTERVAL_KEYS = ['from', 'to', 'label', 'line_color', 'block_font_size', 'position', 'layer', 'entities'];

const GRAPH_KEYS = [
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

const CARD_KEYS = [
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
const ONLY_AT = {
  show_handle: ['start', 'target'],
  current_limit: ['start', 'target'],
  use_entity_range: ['start', 'current', 'target'],
};

// volby, které do konfigurace karet přidává sám Home Assistant
const HA_KEYS = [
  'type',
  'view_layout',
  'layout_options',
  'grid_options',
  'visibility',
  'card_mod',
  'disabled',
  'metadata',
];

const ENUMS = {
  position: ['above', 'below', 'auto'],
  current_limit: ['none', 'min', 'max'],
  label_position: ['above', 'inline'],
  chart_type: ['bar', 'line'],
  overlap: ['none', 'tips', 'full'],
  axis: ['value', 'time'],
  time_range: ['session', 'hours'],
  width: ['position', 'full'],
};

const CARD_DEFAULTS = {
  show_name: false,
  show_icon: true,
  state_color: true,
  line_color: 'expected',
  layer_gap: 8,
};

// výchozí hodnoty, které se do konfigurace nezapisují
const POINT_DEFAULTS = {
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

const ENTRY_DEFAULTS = { show_name: 'inherit', show_icon: 'inherit', state_color: 'inherit' };
const INTERVAL_DEFAULTS = { position: 'auto', layer: 'auto' };

const GRAPH_DEFAULTS = {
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
const COLOR_KEYS = ['current_color', 'target_color', 'line_color', 'icon_color'];

const GRAPH_COLOR_KEYS = ['color_from', 'color_to'];
const EDITOR_COLORS = [...COLOR_KEYS, ...GRAPH_COLOR_KEYS, 'color'];
const TEMPLATE_KEYS = ['value', 'name', 'label', 'icon', 'icon_color', 'color', 'name_color', 'line_color'];

/**
 * Tvar posuvníku podle tloušťky: 2-8 px = úzký (úchyt 3x tloušťka), 20-80 px = široký (úchyt 2/3 tloušťky), jinak široký
 * podle motivu; hodnoty mimo rozsah se ignorují. Výchozí vzhled čte proměnné motivu HA (Tile slider / ha-slider).
 */
const applyShape = (node, { bar_height: height, font_size: font }) => {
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
const paint = (card) => {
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

const layerOf = (v) => (Number.isInteger(Number(v)) && v >= 1 && v <= LAYERS ? Number(v) : 0); // 0 = vybere karta

// nálezy jsou data, přeloží se až při zobrazení (při setConfig ještě není znám jazyk)
// neznámé volby i hodnoty v konfiguraci zůstávají (uložení v editoru je nesmaže), karta je nepoužije
const sanitize = (config) => {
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

// některé prvky HA načítá až s kartami, které je používají, proto se o ně v případě potřeby požádá
let requested = false;

const loadHaElement = (tag) => {
  if (requested || customElements.get(tag) || !window.loadCardHelpers) return;
  requested = true;
  window.loadCardHelpers().then((h) => h.createCardElement({ type: 'entities', entities: [] }));
};

/** Klepnutí, podržení a dvojklik rozpozná stejný prvek HA jako u vestavěných karet (kruh při podržení, zrušení posunutím). */
const bindHaActions = (target, options) => {
  const bind = () => {
    const handler = document.body.querySelector('action-handler') || el('action-handler', '', document.body);
    handler.bind(target, options);
  };
  if (customElements.get('action-handler')) {
    bind();
  } else {
    loadHaElement('action-handler');
    customElements.whenDefined('action-handler').then(bind);
  }
};

const hasAction = (action) => !!action && action.action !== 'none';

/**
 * Prvky popisků. Vrací funkce, které vytvoří blok bodu a blok intervalu; parent = kam patří (karta, nebo hodnoty z historie),
 * shield = zastaví události bloku, aby nespustily akci celé karty.
 */
const blockBuilders = (card, shield) => {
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

const GRAPH = {
  BAR: 6, // šířka sloupce
  ZERO: 3, // odsazení nuly od vnější hrany slideru
  TIP: 4, // kolik z konce sloupce musí být vidět nad popiskem, který ho překrývá, a mezera mezi koncem a svislicí
  LINE: 14, // mezera mezi koncem sloupce a vodorovnou čárou nebo popiskem bodu, vejde se do ní viditelný kus svislice
  COVER: 200, // cena popisků, které by zakryly celý graf, v pixelech výšky
  AUTO: [40, 56, 72, 88, 104], // výšky bez omezení; s viditelnými špičkami se vybírá, při které popisky zaberou nejméně
  LAYER: 20, // výška jednořádkové vrstvy popisků, použije se místo prázdných vrstev a těch, které na straně grafu chybí
  SEARCH: 24, // kolik hodin zpět se hledá začátek průběhu
  LOW: 16, // nejmenší výška, na kterou ho stlačí pevná výška karty
};

/**
 * Úseky mezi změnami aktuální hodnoty (from → to) a průměrná kladná a záporná intenzita během každého z nich.
 * Doba před začátkem průběhu (since) se nepočítá, ani ta s nulovou nebo neznámou intenzitou, protože se v ní průběh
 * neposouvá.
 */
const graphSegments = (current, intensity, since, now) => {
  // neznámá hodnota úsek nedělí, pokud se po ní vrátí ta samá
  const steps = current.filter((e) => e.v !== null).filter((e, i, all) => e.v !== all[i - 1]?.v);
  const segments = steps.map(({ t, v }, i) => ({
    t: Math.max(t, since),
    end: steps[i + 1]?.t ?? now,
    from: v,
    to: steps[i + 1]?.v ?? v,
  }));
  let j = 0;
  return segments
    .filter(({ t, end }) => end > t)
    .map((segment) => {
      const { t, end } = segment;
      let [pos, neg, time] = [0, 0, 0];
      while (j < intensity.length - 1 && intensity[j + 1].t <= t) j++;
      for (let k = j; k < intensity.length && intensity[k].t < end; k++) {
        const value = intensity[k].v;
        const dt = Math.min(end, intensity[k + 1]?.t ?? end) - Math.max(t, intensity[k].t);
        if (!value || dt <= 0) continue;
        time += dt;
        if (value > 0) pos += value * dt;
        else neg -= value * dt;
      }
      return { ...segment, pos: time ? pos / time : 0, neg: time ? neg / time : 0 };
    });
};

/** Výšky sloupců jako podíl z nejvyššího (max), obě strany ve stejném měřítku; null = není co kreslit. */
const scaleColumns = (columns, l, r) => {
  const top = {
    above: Math.max(0, ...columns.map((c) => c.above)),
    below: Math.max(0, ...columns.map((c) => c.below)),
  };
  const max = Math.max(top.above, top.below);
  if (!max) return null;
  columns.forEach((c) => {
    c.above /= max;
    c.below /= max;
  });
  return { columns, left: l, right: r, above: top.above / max, below: top.below / max, max };
};

/**
 * Sloupce podle hodnoty slideru, mezi startem a aktuální hodnotou, rozměry v pixelech od startu. Když některým místem
 * prošla víckrát, sloupec je průměr všech průchodů a jeho čas (from až to) je z toho posledního.
 */
const valueColumns = (segments, start, current, { toX, pitch, gap }) => {
  const [xs, xc] = [toX(start), toX(current)];
  const len = Math.abs(xc - xs);
  if (len < 2) return null;
  const at = (v) => ((v - start) / (current - start)) * len;
  const count = Math.max(1, Math.ceil((len - 2) / pitch)); // zbytek užší než 2 px se nekreslí
  const sums = Array.from({ length: count }, () => ({ pos: 0, neg: 0, posW: 0, negW: 0 }));
  const add = (s, seg, weight) =>
    ['pos', 'neg']
      .filter((k) => seg[k])
      .forEach((k) => {
        s[k] += seg[k] * weight;
        s[`${k}W`] += weight;
      });
  segments.forEach((seg) => {
    const [a, b] = [at(seg.from), at(seg.to)].sort((x, y) => x - y);
    for (let k = Math.max(0, Math.floor(a / pitch)); k < count && k * pitch < b; k++) {
      const part = Math.min(b, (k + 1) * pitch) - Math.max(a, k * pitch);
      if (part <= 0) continue;
      add(sums[k], seg, part);
      // během úseku se hodnota posouvá rovnoměrně
      const times = [Math.max(a, k * pitch), Math.min(b, (k + 1) * pitch)]
        .map((x) => seg.t + ((seg.end - seg.t) * Math.abs(x - at(seg.from))) / (b - a))
        .sort((x, y) => x - y);
      if (!(times[0] - sums[k].to < 1)) sums[k].from = times[0];
      sums[k].to = times[1];
    }
  });
  // hodnota se od poslední změny nepohnula: ukáže se, jen když sloupec ještě nic nemá
  const last = segments[segments.length - 1];
  const tail = last && sums[clamp(Math.floor(at(last.from) / pitch), 0, count - 1)];
  if (tail && !tail.posW && !tail.negW) {
    add(tail, last, 1);
    Object.assign(tail, { from: last.t, to: last.end });
  }

  const dir = Math.sign(xc - xs);
  const columns = sums.map((s, k) => {
    const ends = [xs + dir * k * pitch, xs + dir * Math.min(len, (k + 1) * pitch - gap)];
    return {
      left: Math.min(...ends),
      right: Math.max(...ends),
      above: s.posW ? s.pos / s.posW : 0,
      below: s.negW ? s.neg / s.negW : 0,
      from: s.from,
      to: s.to,
    };
  });
  if (dir < 0) columns.reverse();
  return scaleColumns(columns, Math.min(xs, xc), Math.max(xs, xc));
};

/**
 * Sloupce podle času from až until, čas from leží v bodě x a sekunda má scale pixelů. Hranice sloupců jsou násobky jejich
 * délky od času anchor. Výška je časový průměr, doba s nulovou intenzitou se tedy počítá.
 */
const timeColumns = (intensity, { from, until, anchor, x, scale, pitch, gap }) => {
  const right = x + (until - from) * scale;
  if (!(right - x >= 2)) return null;
  const width = pitch / scale;
  const first = Math.floor((from - anchor) / width);
  const sums = Array.from({ length: Math.ceil((until - anchor) / width) - first }, () => ({ pos: 0, neg: 0, time: 0 }));
  intensity.forEach(({ t, v }, i) => {
    const [a, b] = [Math.max(from, t), Math.min(until, intensity[i + 1]?.t ?? until)];
    if (v === null || b <= a) return;
    for (let k = Math.floor((a - anchor) / width) - first; k < sums.length && anchor + (first + k) * width < b; k++) {
      const dt = Math.min(b, anchor + (first + k + 1) * width) - Math.max(a, anchor + (first + k) * width);
      if (dt <= 0 || !sums[k]) continue;
      sums[k].time += dt;
      sums[k][v > 0 ? 'pos' : 'neg'] += Math.abs(v) * dt;
    }
  });
  const at = (k) => x + (anchor + (first + k) * width - from) * scale;
  const columns = sums
    .map((s, k) => ({
      left: Math.max(x, at(k)),
      right: Math.min(right, at(k + 1) - gap),
      above: s.time ? s.pos / s.time : 0,
      below: s.time ? s.neg / s.time : 0,
      from: Math.max(from, anchor + (first + k) * width),
      to: Math.min(until, anchor + (first + k + 1) * width),
    }))
    .filter((c) => c.right - c.left >= 1);
  return scaleColumns(columns, x, right);
};

/**
 * Rozložení popisků je čistá geometrie bez DOM, aby šlo zkoušet víc variant.
 *
 * Blok (popisek bodu nebo intervalu) má tyto vlastnosti:
 *   kind           'point' = bod, 'span' = interval
 *   position       nastavená strana, 'auto' = vybere se; defaultSide = strana, která se zkouší první; side = vybraná strana
 *   layer          vrstva určená v nastavení, 0 = vybere se; lane = skutečné patro od 0
 *   x1, x2         kraje intervalu, u bodu obě hodnoty stejné; anchor = jejich střed, místo svislice bodu
 *   width, height  rozměry popisku; fullWidth = šířka před zkrácením, cutWidth = zkrácená šířka, 0 = nezkrácený
 *   center         střed popisku; idealCenter = střed, kdyby s ničím nekolidoval
 *   left, right    místo, které zabírá popisek bodu, i s mezerou
 *   fits           popisek intervalu se vejde mezi jeho svislice
 *   mode           'point' = bod, 'online' = na čáře, 'lift' = nad čárou, 'far' = nad čárou i nad texty sousedů (o raise);
 *                  null = nezobrazuje se
 *   textLeft, textRight   kraje popisku intervalu v patře
 *   level          vzdálenost středu popisku bodu od hrany patra
 */

const GAP = 16; // mezera mezi sliderem a prvním patrem
const TEXT_GAP = 4; // mezera mezi popiskem intervalu a sousedním textem
const STEM = 5; // mezera mezi sliderem a svislicí

/** Dva obdélníky se překrývají. */
const overlaps = (a, b) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

/** Levá a pravá hrana bloku. */
const bounds = (b) => [b.center - b.width / 2, b.center + b.width / 2];

/** Bloky se vodorovně překrývají nebo skoro dotýkají. */
const collide = (a, b) => {
  const [al, ar] = bounds(a);
  const [bl, br] = bounds(b);
  return al - 2 < br && bl - 2 < ar;
};

/** Rozměry a mezery, se kterými rozložení počítá; v = hodnoty bodů, labelHalf a graph viz níž. */
const makeCtx = (width, v, config, barHeight, labelHalf, graph) => {
  const span = v.max - v.min || 1;
  const toPart = (x) => clamp((x - v.min) / span, 0, 1);
  const overhang = 7; // blok přesahuje svislici o přesah textu 3 px + odsazení bloku 4 px
  return {
    width,
    toPart,
    barHeight,
    overhang,
    // { graph: sloupce nebo null, overlap, sizes: výšky v px, ze kterých se vybírá, layers: místo toho výška ve vrstvách, cap: nejvýš px }
    graph,
    toX: (x) => INSET + toPart(x) * (width - 2 * INSET),
    edgePad: 4, // odsazení popisku zarovnaného ke kraji intervalu
    lift: 4, // mezera mezi čárou a popiskem vysunutým nad čáru
    minWidth: 56, // užší zkrácený popisek min/max se raději skryje
    spacing: 6, // minimální mezera mezi popisky current a target
    // polovina výšky nejvyššího popisku intervalu (měří se u všech, aby vzdálenosti nezávisely na tom, co je právě vidět)
    labelHalf,
    // první čára: tak daleko, aby popisek vystředěný na čáře měl od slideru 8 px
    firstLine: Math.max(0, labelHalf + 8 - GAP),
    layerGap: Math.max(0, Number(config.layer_gap ?? CARD_DEFAULTS.layer_gap)), // minimální mezera mezi vrstvami
    shortStems: !!config.short_stems,
    wallLeft: INSET - overhang, // popisky nepřesahují konce slideru o víc než přesah
    wallRight: width - INSET + overhang,
  };
};

/** Přípustný rozsah levé hrany bloku: svislice (kotva x) musí zůstat uvnitř bloku. */
const feasible = (ctx, b, x) => {
  const lo = Math.max(ctx.wallLeft, x - b.width + ctx.overhang);
  const hi = Math.min(ctx.wallRight - b.width, x - ctx.overhang);
  if (lo <= hi) return [lo, hi];
  const c = clamp(x - b.width / 2, 0, Math.max(0, ctx.width - b.width));
  return [c, c];
};

/** Blok má co ukázat; interval může mít jen popisek a popisek ze šablony může být prázdný. */
const hasContent = (b) => b.rows.length > 0 || !!(b.captionNode && !b.captionNode.hidden);

/** Interval o leží uvnitř širšího intervalu b. */
const isInside = (o, b) => o.x1 >= b.x1 - 1 && o.x2 <= b.x2 + 1 && o.x2 - o.x1 < b.x2 - b.x1 - 0.5;

/** Vystředí blok nad kotvou, pokud nenarazí na kraj karty. */
const placeBlock = (ctx, b) => {
  const [lo, hi] = feasible(ctx, b, b.anchor);
  b.center = clamp(b.anchor - b.width / 2, lo, hi) + b.width / 2;
  b.idealCenter = b.center; // poloha bez kolizí
};

/** Kreslení grafu, popisků a jejich čar podle hotového plánu. */
class Drawing {
  constructor(card) {
    this.card = card;
  }

  /** Vrstvy odspodu: plochy grafu, obrysy čar, spojnice grafu, čáry popisků; popisky a úchyty jsou nad tím vším. */
  build(stage, bare) {
    const svg = stage.appendChild(document.createElementNS(SVG, 'svg'));
    const group = (name, parent) => {
      const g = parent.appendChild(document.createElementNS(SVG, 'g'));
      g.setAttribute('class', name);
      return g;
    };
    // bez pozadí není barva, kterou by se graf pod čarami a popisky překryl, proto se z něj jejich místo vyřízne
    const cut = (name, target) => {
      const mask = svg.appendChild(document.createElementNS(SVG, 'mask'));
      mask.id = `cut-${name}`;
      Object.entries({ maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: '100%', height: '100%' }).forEach(([k, v]) =>
        mask.setAttribute(k, v),
      );
      mask.innerHTML = '<rect width="100%" height="100%" fill="#fff"/>';
      target?.setAttribute('mask', `url(#${mask.id})`);
      return group(name, mask);
    };
    const graph = bare ? group('graph', svg) : svg;
    this.fills = group('fills', graph);
    this.halo = bare ? cut('halo', this.fills) : group('halo', graph);
    this.curves = group('curves', graph);
    this.lines = group('lines', svg);
    this.under = bare ? cut('under', graph) : null;
    this.underPast = bare ? cut('past-under') : null; // místo pod popisky z historie ve zvýrazněném sloupci
    this.drawnGraph = '';
  }

  /** Čára popisku b, na kartě i s obrysem. */
  line(x1, y1, x2, y2, b, into) {
    const l = document.createElementNS(SVG, 'line');
    Object.entries({ x1, y1, x2, y2 }).forEach(([k, n]) => l.setAttribute(k, Math.round(n) + 0.5));
    if (into === this.lines) this.halo.appendChild(l.cloneNode()).owner = b;
    if (b.lineTone) l.style.stroke = b.lineTone;
    into.appendChild(l).owner = b;
  }

  /** Graf průběhu: kladné hodnoty nad sliderem, záporné pod ním, každá strana má vlastní nulu u hrany slideru. */
  graph({ barHeight }, plan, graph, size) {
    [this.fills, this.curves].forEach((g) => {
      g.style.opacity = 1 - percent(this.card.config.graph.transparency, GRAPH_DEFAULTS.transparency) / 100;
    });
    const curves = [];
    const line = this.card.config.graph.chart_type === 'line';
    const n = (x) => Number(x.toFixed(1));
    const draw = (side) => {
      const dir = side === 'above' ? -1 : 1;
      const zero = plan.above.extent + (dir > 0 ? barHeight : 0) + dir * GRAPH.ZERO;
      const y = (part) => n(zero + dir * part * size);
      if (!line) {
        return graph.columns
          .filter((c) => c[side] * size >= 0.5)
          .map((c) => {
            const r = Math.min(2, (c.right - c.left) / 2, c[side] * size);
            const [l, e, top] = [n(c.left), n(c.right), y(c[side])];
            const inner = n(top - dir * r);
            return `<path fill="url(#${side})" d="M${l} ${n(zero)}V${inner}Q${l} ${top} ${n(l + r)} ${top}H${n(e - r)}Q${e} ${top} ${e} ${inner}V${n(zero)}Z"/>`;
          })
          .join('');
      }
      // spojnice vede středy sloupců; do nuly klesne tam, kde sousední sloupec pokračuje na druhé straně
      const runs = [];
      graph.columns.forEach((c, i) => {
        if (!c[side]) return;
        const [prev, next] = [graph.columns[i - 1], graph.columns[i + 1]];
        if (!prev?.[side]) runs.push([[c.left, prev && (prev.above || prev.below) ? 0 : c[side]]]);
        const run = runs[runs.length - 1];
        run.push([(c.left + c.right) / 2, c[side]]);
        if (!next?.[side]) run.push([c.right, next && (next.above || next.below) ? 0 : c[side]]);
      });
      return runs
        .map((run) => {
          const d = run.map(([x, part]) => `${n(x)} ${y(part)}`).join('L');
          const [from, to] = [run[0][0], run[run.length - 1][0]].map(n);
          curves.push(`<path class="curve" d="M${d}"/>`);
          return `<path class="area" fill="url(#${side})" d="M${from} ${n(zero)}L${d}L${to} ${n(zero)}Z"/>`;
        })
        .join('');
    };
    const gradient = (id, y1, y2) =>
      `<linearGradient id="${id}" x1="0" x2="0" y1="${y1}" y2="${y2}"><stop class="from"/>` +
      '<stop class="to" offset="1"/></linearGradient>';
    const fills = graph
      ? `<defs>${gradient('above', 1, 0)}${gradient('below', 0, 1)}</defs>${draw('above')}${draw('below')}`
      : '';
    const lines = curves.join('');
    // při posouvání úchytu se graf většinou nemění
    if (this.drawnGraph !== fills + lines) {
      this.drawnGraph = fills + lines;
      this.fills.innerHTML = fills;
      this.curves.innerHTML = lines;
    }
    this.halo.innerHTML = lines.replaceAll(' class="curve"', '');
  }

  /** Rozměry řádků bloku. */
  readRows(b) {
    b.inner = b.node.clientWidth;
    b.lines = [...b.node.children]
      .filter((node) => node.offsetWidth)
      .map((node) => ({ node, width: node.offsetWidth, height: node.offsetHeight, y: node.offsetTop }));
  }

  /** Každý řádek bloku zvlášť vystředí nad kotvou (svislice bodu, střed intervalu), jak to blok dovolí; vrátí polohu řádků. */
  centerRows(b, left, top) {
    const dx = b.anchor - (left + b.width / 2);
    return b.lines.map(({ node, width: w, height: h, y }) => {
      const slack = Math.max(0, (b.inner - w) / 2);
      const x = clamp(dx, -slack, slack);
      node.style.transform = Math.abs(x) > 0.5 ? `translateX(${x}px)` : '';
      const l = left + (b.width - w) / 2 + x;
      return { left: l, right: l + w, top: top + y, bottom: top + y + h };
    });
  }

  /** Vykreslí popisky podle hotového plánu pater, jejich čáry do skupiny into; barTop = horní hrana posuvníku. */
  labels(ctx, plan, barTop = plan.above.extent, into = this.lines) {
    into.textContent = '';
    // rozměry řádků se čtou najednou, až mají všechny bloky svou šířku
    const blocks = [plan.above, plan.below].flatMap(({ lanes }) => lanes.flat());
    blocks.forEach((b) => {
      b.node.style.maxWidth = b.cutWidth ? `${b.cutWidth}px` : '';
    });
    blocks.forEach((b) => this.readRows(b));
    const rows = [
      ...this.side(ctx, plan.above, -1, barTop, into),
      ...this.side(ctx, plan.below, 1, barTop + ctx.barHeight, into),
    ];
    const under = into === this.lines ? this.under : this.underPast;
    if (under) {
      under.innerHTML = rows
        .map(
          ({ left, right, top, bottom }) =>
            `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" rx="4"/>`,
        )
        .join('');
    }
  }

  /** Popisky a čáry jedné strany; dir = směr od posuvníku (-1 nahoru, 1 dolů), zero = hrana posuvníku na této straně; vrátí polohu řádků popisků. */
  side(ctx, { lanes, laneSizes, offset, stemEnd }, dir, zero, into) {
    // kam nejblíž k posuvníku smí svislice v místě x, která začíná ve výšce y
    const stemLimit = (x, y) => zero + dir * stemEnd(x, dir * (y - zero));
    let edge = zero + dir * (GAP + offset);
    const placed = []; // řádky popisků a čáry bližších pater, kterým se svislice vyhýbají
    lanes.forEach((lane, n) => {
      const { lineOffset, height, stem } = laneSizes[n];
      const lineY = edge + dir * lineOffset; // hladina vodorovných čar patra
      const points = lane.filter((b) => b.kind === 'point').sort((a, b) => a.left - b.left);
      const spans = lane.filter((b) => b.kind === 'span');
      const rows = lane.flatMap((b) => {
        const draw = (x1, y1, x2, y2) => this.line(x1, y1, x2, y2, b, into);
        if (b.kind === 'point') {
          // ve vrstvě s intervaly středem na úrovni vodorovné čáry, jinak zarovnaný blízkou hranou
          const center = edge + dir * b.level;
          const from = center - dir * (b.height / 2 + 2);
          const to = stemLimit(b.anchor, from);
          if (dir * (from - to) > 0) draw(b.anchor, to, b.anchor, from);
          return this.place(b, center);
        }
        // krátké svislice mají ve vnější vrstvě pevnou délku, jinak vedou až k posuvníku
        const end = lineY - dir * stem;
        for (const x of [b.x1, b.x2]) {
          const over = points.find((p) => p.left < x && x < p.right);
          const from = over ? edge + dir * (over.level - over.height / 2 - 2) : lineY;
          if (!stem) this.stem(x, from, stemLimit(x, from), -dir, placed, draw);
          else if (dir * (from - end) > 0) draw(x, from, x, end);
        }
        const left = b.center - b.width / 2;
        if (b.mode === 'online') {
          this.level(b.x1, left, lineY, points, draw);
          this.level(left + b.width, b.x2, lineY, points, draw);
          return this.place(b, lineY);
        }
        // úzký interval: popisek nad čárou (čára zůstane vidět), na střed nebo posunutý jen tolik, kolik je nutné
        this.level(b.x1, b.x2, lineY, points, draw);
        return this.place(b, lineY + dir * ((b.mode === 'far' ? b.raise : ctx.lift) + b.height / 2));
      });
      // vodorovné čáry intervalů tohoto patra: svislice z vnějších pater u nich končí, kromě společných krajů
      const lines = spans.map((b) => ({ left: b.x1 + 1.5, right: b.x2 - 1.5, top: lineY, line: true }));
      placed.push(...rows, ...lines);
      edge += dir * (height + ctx.layerGap);
    });
    return placed.filter((o) => !o.line);
  }

  /** Umístí popisek středem do výšky y; vrátí polohu jeho řádků. */
  place(b, y) {
    const left = b.center - b.width / 2;
    b.top = y - b.height / 2;
    Object.assign(b.node.style, { left: `${left}px`, top: `${b.top}px` });
    return this.centerRows(b, left, b.top);
  }

  /** Vodorovná čára; za popisky bodů ve stejné vrstvě (seřazenými zleva) se nekreslí. */
  level(from, to, y, points, draw) {
    let x = from;
    for (const p of points) {
      if (p.right <= x || p.left >= to) continue;
      if (p.left > x) draw(x, y, p.left, y);
      x = p.right;
    }
    if (x < to) draw(x, y, to, y);
  }

  /**
   * Svislice z výšky y k posuvníku, nejdál do limit; toBar = směr k posuvníku. Za popisky bližších vrstev se přeruší,
   * u první cizí vodorovné čáry končí.
   */
  stem(x, y, limit, toBar, placed, draw) {
    const pos = (at) => toBar * at; // roste směrem k posuvníku
    const hit = placed.filter((o) => o.left - 1 <= x && x <= o.right + 1);
    const end = Math.min(pos(limit), ...hit.filter((o) => o.line).map((o) => pos(o.top) - 3));
    const texts = hit
      .filter((o) => !o.line)
      .map((o) => [pos(o.top), pos(o.bottom)].sort((a, b) => a - b))
      .sort((a, b) => a[0] - b[0]);
    let from = pos(y);
    for (const [textStart, textEnd] of [...texts, [Infinity, Infinity]]) {
      const to = Math.min(end, textStart - 3);
      if (to - from > 3) draw(x, toBar * from, x, toBar * to);
      from = Math.max(from, textEnd + 3);
    }
  }
}

/** Texty hodnot ve formátu, který má uživatel nastavený v Home Assistantu. */
class Formatter {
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
}

/** Nové záznamy historie připojí k dosavadním a zahodí ty starší než since, kromě posledního (stav na začátku). */
const mergeHistory = (old, added, since) => {
  let list = [...old, ...added];
  if (old.length && added.length && added[0].t <= old[old.length - 1].t) {
    list = [...new Map(list.map((e) => [e.t, e])).values()].sort((a, b) => a.t - b.t);
  }
  const first = list.findIndex((e) => e.t > since);
  return list.slice(Math.max(0, (first < 0 ? list.length : first) - 1));
};

/** Poslední záznam historie do času t; undefined = historie tak daleko nesahá. */
const recordAt = (list, t) => {
  let [a, b] = [0, list.length];
  while (a < b) {
    const m = (a + b) >> 1;
    if (list[m].t <= t) a = m + 1;
    else b = m;
  }
  return list[a - 1];
};

/**
 * Začátek průběhu z historie: konec doby, kdy byla hodnota naposledy na startu (nebo za ním). Když už tehdy běžela
 * intenzita, patří k průběhu i ona, proto se začátek posune na chvíli, kdy naskočila. Intenzita s opačným znaménkem
 * hodnotu na start teprve přivedla, k průběhu nepatří. S pauses se nulová a neznámá intenzita bere jako přestávka
 * průběhu, ne jako jeho začátek.
 */
const sessionStart = (current, intensity, start, value, tolerance, pauses = false) => {
  const known = current.filter((e) => e.v !== null);
  if (!known.length) return null;
  const dir = Math.sign(value - start) || 1;
  const atStart = (e) => dir * (e.v - start) <= tolerance;
  let i = known.length - 1;
  while (i >= 0 && !atStart(known[i])) i--;
  if (i < 0) return known[0].t;
  const left = known[i + 1]?.t ?? Infinity;
  while (i > 0 && known[i - 1].v === known[i].v) i--;
  let k = intensity.length - 1;
  while (k >= 0 && intensity[k].t >= left) k--;
  while (pauses && k > 0 && !intensity[k].v) k--;
  if (!intensity[k]?.v) return known.find((e) => e.t >= left)?.t ?? null;
  const sign = Math.sign(intensity[k].v);
  const belongs = ({ v }) => (v ? Math.sign(v) === sign : pauses);
  while (k > 0 && belongs(intensity[k - 1])) k--;
  return Math.max(known[i].t, intensity[k].t);
};

/**
 * Čas (v sekundách) ze stavu entity nebo výsledku šablony: datum a čas, unixový čas, samotný čas dne nebo doba. Doba
 * (číslo nebo h:mm s jednotkou času) se počítá od poslední změny, dir -1 = uplynulá, 1 = zbývající. U času dne se vezme
 * u začátku poslední výskyt před near, u konce první po něm.
 */
const TIME_UNITS = { ms: 0.001, s: 1, min: 60, h: 3600, d: 86400 };

const toTime = (raw, { unit, changed, dir, near }) => {
  const clock = /^(\d+):(\d\d)(?::(\d\d))?$/.exec(String(raw).trim());
  const seconds = clock && clock[1] * 3600 + clock[2] * 60 + Number(clock[3] || 0);
  if (unit in TIME_UNITS && (clock || isNum(raw))) return changed + dir * (clock ? seconds : raw * TIME_UNITS[unit]);
  if (isNum(raw)) return raw >= 1e12 ? raw / 1000 : raw >= 1e9 ? Number(raw) : null;
  if (clock) {
    const day = new Date(near * 1000).setHours(0, 0, 0, 0) / 1000;
    return [-1, 0, 1]
      .map((n) => day + n * 86400 + seconds)
      .filter((x) => dir * (x - near) >= 0)
      .sort((a, b) => dir * (a - b))[0];
  }
  const parsed = Date.parse(raw) / 1000;
  return Number.isNaN(parsed) ? null : parsed;
};

/** Historie entit pro graf průběhu a sloupce, které se z ní kreslí. */
class GraphHistory {
  constructor(card) {
    this.card = card;
  }

  /** Bez historie aktuální hodnoty nejde kreslit podle hodnoty ani najít začátek průběhu, pokud není nastavený. */
  get needsCurrent() {
    const { axis, time_range: range } = this.card.graphMode;
    return axis === 'value' || (range === 'session' && !this.card.config.graph.start_time);
  }

  /** Entity, jejichž historii graf čte: intenzita a aktuální hodnota (i jako záloha, když nastavený začátek není znám). */
  sources() {
    const { axis, time_range: range } = this.card.graphMode;
    const { current } = this.card.sources;
    const extra = this.needsCurrent || ((axis === 'value' || range === 'session') && current?.entity);
    return [{ entity: this.card.config.graph.intensity }, ...(extra ? [current] : [])];
  }

  /** Kolik hodin historie graf čte. */
  get hours() {
    const { axis, time_range: range } = this.card.graphMode;
    return axis === 'time' && range === 'hours'
      ? Number(this.card.config.graph.hours_to_show) || GRAPH_DEFAULTS.hours_to_show
      : GRAPH.SEARCH;
  }

  /** Začátek (start_time) nebo konec (end_time) průběhu z entity v sekundách; undefined = není nastavený nebo známý, null = není to čas. */
  time(key, near) {
    const st = this.card.hass.states[this.card.config.graph[key]];
    if (!st || ['unknown', 'unavailable', ''].includes(st.state)) return undefined;
    const { has_date: dated, timestamp, unit_of_measurement: unit } = st.attributes;
    // u input_datetime s datem je přesný čas v atributu, stav je v časovém pásmu serveru
    return toTime(dated && timestamp ? timestamp : st.state, {
      unit,
      changed: Date.parse(st.last_updated) / 1000 || Date.now() / 1000,
      dir: key === 'start_time' ? -1 : 1,
      near,
    });
  }

  /** Přihlásí k odběru historii intenzity a podle potřeby i aktuální hodnoty; HA pak posílá i nové změny. */
  sync() {
    const wanted = this.card.isConnected && this.card.hass && this.card.config?.graph.intensity;
    const sources = wanted ? this.sources() : [];
    // nastavený začátek může být dřív
    const since = () => {
      const now = Date.now() / 1000;
      return Math.min(now - this.hours * 3600, this.time('start_time', now) ?? now);
    };
    const key =
      wanted && sources.every((s) => s?.entity)
        ? JSON.stringify([this.hours, ...sources.map((s) => [s.entity, s.attribute])])
        : '';
    if (key === (this.key || '') && !(key && since() < this.since - 60)) return;
    this.since = key && since();
    this.key = key;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.data = null;
    this.card.popup.reset();
    if (!key) return;
    const history = { lists: sources.map(() => []) };
    const done = () => {
      this.data = history;
      this.card.queueUpdate();
    };
    this.unsubscribe = this.stream(
      sources.map((s) => s.entity),
      sources.some((s) => s.attribute),
      since,
      (records) => {
        history.lists = sources.map(({ entity, attribute }, i) =>
          mergeHistory(
            history.lists[i],
            records(entity).map((e) => {
              const raw = attribute ? e.a?.[attribute] : e.s;
              return { ...e, v: isNum(raw) ? Number(raw) : null };
            }),
            since(),
          ),
        );
        done();
      },
      (e) => {
        history.error = e.message;
        done();
      },
    );
  }

  /** Odebírá historii entit od času since(); add dostane funkci, která vrátí nové záznamy entity. Vrátí odhlášení. */
  stream(ids, attributes, since, add, fail) {
    let active = true;
    let start;
    const sub = this.card.hass.connection.subscribeMessage(
      ({ states }) => {
        // stav platný už na začátku má místo času poslední změny začátek historie
        if (active)
          add((id) =>
            (states[id] || []).map(({ lu: t, lc = t, s, a }) => ({
              t,
              s,
              a,
              changed: Math.abs(t - start) < 0.01 ? undefined : lc,
            })),
          );
      },
      {
        type: 'history/stream',
        entity_ids: [...new Set(ids)],
        // po obnovení spojení se zpráva posílá znovu, okno historie se přitom má počítat od té chvíle
        get start_time() {
          start = since();
          return new Date(start * 1000).toISOString();
        },
        minimal_response: !attributes,
        no_attributes: !attributes,
        significant_changes_only: !attributes,
      },
    );
    sub.catch((e) => {
      if (active) fail(e);
    });
    return () => {
      active = false;
      sub
        .then((unsubscribe) => unsubscribe())
        .catch(() => {
          /* odběr nevznikl nebo je spojení zavřené */
        });
    };
  }

  /** Sloupce grafu pro šířku W, nebo null, když se graf nekreslí. */
  columns(W) {
    const { min, max, current } = this.card.values;
    if (!this.data?.lists[0].length || !(max > min)) return null;
    const [intensity, history] = this.data.lists;
    const c = this.card.config.graph;
    const gap = c.chart_type === 'line' ? 0 : Math.max(0, Number(c.bar_gap ?? GRAPH_DEFAULTS.bar_gap));
    const { toX } = makeCtx(W, this.card.values, this.card.config);
    const { axis, time_range: range, width } = this.card.graphMode;
    const now = Date.now() / 1000;
    const start = clamp(this.card.values.start ?? min, min, max);
    const target = clamp(this.card.values.target ?? max, min, max);
    const since = (pauses) =>
      this.time('start_time', now) ??
      (history && current !== null
        ? sessionStart(history, intensity, start, current, (max - min) / 200, pauses)
        : null);
    const pitch = GRAPH.BAR + gap;
    if (axis === 'value') {
      if (!history.length || current === null) return null;
      const segments = graphSegments(history, intensity, since(true) ?? now, now);
      return valueColumns(segments, start, clamp(current, min, max), {
        toX,
        gap,
        pitch,
      });
    }

    let [from, end, until] = [now - this.hours * 3600, now, now];
    if (range === 'session') {
      from = since();
      if (from === null || from >= now) return null;
      // po dosažení cíle průběh končí s poslední intenzitou, dál už se graf nezhušťuje
      const last = intensity.findLastIndex((e) => e.v);
      if (current !== null && target > start && current >= target && intensity[last + 1]?.t > from)
        until = intensity[last + 1].t;
      end = this.time('end_time', from) ?? null;
      if (end === null || end <= from) {
        // odhad: zbytek cesty k cíli potrvá v poměru k dosud uplynulému času; při pohybu od cíle odhadnout nejde
        const done = current === null ? -1 : (current - start) / (target - start);
        if (done >= 0 && done < 0.005) return null;
        end = done > 0 ? from + (until - from) / done : until;
      }
    }
    const [x, to] = (width === 'full' ? [min, max] : ordered({ start, target })).map(toX);
    // když průběh trvá déle, graf pokračuje za cíl; na konci slideru se začne zhušťovat
    const scale = Math.min((to - x) / (end - from), (toX(max) - x) / (until - from));
    return scale > 0
      ? timeColumns(intensity, { from, until, anchor: range === 'session' ? from : 0, x, scale, pitch, gap })
      : null;
  }
}

/** Lišta posuvníku a úchyty startu a cíle: vykreslení, ovládání a odeslání hodnoty entitě. */
class Handles {
  constructor(card) {
    this.card = card;
    this.thinHeight = 0; // tloušťka úzkého posuvníku, 0 = široký
    this.reset();
  }

  /** Zapomene rozpracované změny; nová konfigurace může mít jiné entity. */
  reset() {
    this.drag = null; // { key, value, … } po dobu posouvání úchytu
    this.pending = { start: null, target: null }; // odeslané hodnoty, které entita ještě nepotvrdila
    this.timers = {};
  }

  /** Karta zmizela ze stránky: na potvrzení odeslaných hodnot už se nečeká. */
  release() {
    Object.values(this.timers).forEach(clearTimeout);
    this.pending = { start: null, target: null };
  }

  /** Vytvoří lištu a úchyty; každý úchyt jde vypnout přes show_handle. */
  build(stage, shield) {
    this.inset = this.thinHeight ? 0 : 8; // úchyt širokého slideru je zanořený do vyplněné části
    this.bar = shield(el('div', 'bar', stage), () => this.movable().length > 0);
    this.bar.addEventListener('click', (e) => this.tapBar(e));
    const track = el('div', 'track', this.bar);
    this.targetPart = el('div', 'seg tgt', track);
    this.currentPart = el('div', 'seg cur', track);
    this.enabled = {};
    this.thumbs = {};
    ['start', 'target'].forEach((key) => {
      this.enabled[key] = flag(this.card.config[key].show_handle, undefined, true);
      const thumb = shield(el('button', `thumb ${key}`, stage));
      thumb.setAttribute('role', 'slider');
      this.thumbs[key] = thumb;
      this.bind(key, thumb);
    });
  }

  /** Entita a služba, kterou ovládá úchyt bodu (start nebo target). */
  info(key) {
    const src = this.card.sources[key];
    const entity = src?.entity;
    if (!entity) return null;
    const map = CONTROLS[domainOf(entity)];
    return map ? { entity, service: map[0], key: map[1], attribute: map[2] } : null;
  }

  /** Rozsah, krok a zaokrouhlení pro úchyt bodu. */
  control(key, v) {
    const info = this.info(key);
    const a = (info && this.card.hass.states[info.entity]?.attributes) || {};
    const fan = !!info && domainOf(info.entity) === 'fan';
    const step =
      Math.abs(
        Number(
          fan ? a.percentage_step : this.card.config.step || a.step || a.target_temp_step || a.target_humidity_step,
        ),
      ) || 1;
    const { min: eMin, max: eMax } = info ? entityRange(info.entity, a) : { min: null, max: null };
    let lo = Math.max(v.min, eMin ?? v.min);
    let hi = Math.min(v.max, eMax ?? v.max);
    const base = eMin ?? v.min;
    const decimals = (String(step).split('.')[1] || '').length;
    // stupně ventilátoru bývají zlomky (100 / 3), HA z nich ukládá celou část
    const whole = fan ? 0.999 : 0;
    const snap = (x, fn = Math.round) => {
      const value = base + fn((x + (fn === Math.floor ? whole : 0) - base) / step) * step;
      return fan ? Math.floor(value + 1e-6) : Number(value.toFixed(decimals));
    };
    const [first, last] = [lo, hi];
    const limit = this.card.config[key].current_limit;
    if (v.current !== null) {
      if (limit === 'min') lo = Math.max(lo, snap(v.current - 1e-9, Math.ceil));
      if (limit === 'max') hi = Math.min(hi, snap(v.current + 1e-9, Math.floor));
    }
    // start nejde za cíl a cíl pod start, ani když to dovoluje current_limit; oba zůstávají v mezích své entity
    if (key === 'start' && v.target !== null) hi = Math.max(first, Math.min(hi, snap(v.target + 1e-9, Math.floor)));
    if (key === 'target' && v.start !== null) {
      lo = Math.min(last, Math.max(lo, snap(v.start - 1e-9, Math.ceil)));
      hi = Math.max(hi, lo);
    }
    return { info, range: { lo: Math.min(lo, hi), hi, step, snap } };
  }

  /** Výška karty, vyplnění lišty a úchyty. */
  draw(ctx, plan) {
    const { barHeight, toX, toPart } = ctx;
    const v = this.card.values;
    const barTop = plan.above.extent;
    this.card.stage.style.height = `${barTop + barHeight + plan.below.extent}px`;
    this.bar.style.top = `${barTop}px`;

    // vyplněná část: start (nebo min) → current, světlejší current → target; vše před startem a za cílem je podklad
    const [low, tgt] = ordered(v);
    const s = low ?? v.min;
    const cur = v.current;
    const solid = Math.max(s, cur !== null ? (tgt !== null ? Math.min(cur, tgt) : cur) : (tgt ?? s));
    const light = Math.max(solid, tgt !== null && cur !== null ? Math.max(cur, tgt) : solid);
    Object.assign(this.currentPart.style, {
      left: `${toPart(s) * 100}%`,
      width: `${(toPart(solid) - toPart(s)) * 100}%`,
    });
    Object.assign(this.targetPart.style, {
      left: `${toPart(s) * 100}%`,
      width: `${(toPart(light) - toPart(s)) * 100}%`,
    });

    const handle = this.thinHeight ? 3 * this.thinHeight : barHeight / 2;
    const h = Math.max(barHeight + 16, 36, handle + 16);
    const place = (key, x) => {
      const th = this.thumbs[key];
      const { info, range } = this.controls[key];
      const value = v[key];
      const on = value !== null && this.enabled[key] && info && this.card.hasBound[key];
      th.style.display = on ? '' : 'none';
      th.disabled = !(v.max > v.min); // při neplatném rozsahu se nic neodesílá
      if (!on) return;
      Object.assign(th.style, { left: `${x}px`, top: `${barTop + barHeight / 2 - h / 2}px`, height: `${h}px` });
      th.setAttribute(
        'aria-label',
        asText(this.card.templates.value(this.card.config[key].label)) || this.card.texts[`${key}_value`],
      );
      th.setAttribute('aria-valuemin', range.lo);
      th.setAttribute('aria-valuemax', range.hi);
      th.setAttribute('aria-valuenow', value);
      th.setAttribute('aria-valuetext', this.card.format.point(key, value));
    };
    // úchyty jsou zanořené do vyplněné části: na jejím levém kraji doprava, na pravém doleva
    const left = (value) => Math.min(toX(value ?? v.min) + this.inset, ctx.width - INSET - this.inset);
    const right = (value) => Math.max(toX(value ?? v.min) - this.inset, INSET + this.inset);
    const reversed = low !== v.start;
    place('target', (reversed ? left : right)(v.target));
    place('start', (reversed ? right : left)(v.start));
    this.bar.style.cursor = this.movable().length ? 'pointer' : '';
  }

  /** Úchyty, kterými jde právě hýbat. */
  movable() {
    return ['start', 'target'].filter((k) => this.thumbs[k].style.display !== 'none' && !this.thumbs[k].disabled);
  }

  /** Klepnutí na lištu přesune nejbližší ovladatelný úchyt, v mezích jeho omezení. */
  tapBar(e) {
    const keys = this.movable();
    if (!keys.length) return;
    const rect = this.card.stage.getBoundingClientRect();
    const scale = rect.width / this.card.stage.clientWidth || 1;
    const x = (e.clientX - rect.left) / scale;
    const { min, max } = this.card.values;
    const wanted = min + ((x - INSET) / (this.card.labels.width - 2 * INSET)) * (max - min);
    const off = (k) => Math.abs(this.card.values[k] - wanted);
    // stejně daleko (start = cíl): vpravo od nich se posune cíl, vlevo start
    const key = keys.reduce((a, b) => (off(b) < off(a) || (off(b) === off(a) && wanted > this.card.values[b]) ? b : a));
    const { lo, hi, snap } = this.controls[key].range;
    this.commit(key, clamp(snap(wanted), lo, hi));
  }

  /** Vodorovný střed úchytu na obrazovce. */
  thumbX(key) {
    const r = this.thumbs[key].getBoundingClientRect();
    return r.left + r.width / 2;
  }

  /** Úchyt, který stisk chytí: ten se středem nejblíž prstu; null = kryjí se a rozhodne až směr tažení. */
  pick(own, x) {
    if (this.movable().length < 2) return own;
    const [low, high] = ordered(this.card.values);
    const [s, t] = [this.thumbX('start'), this.thumbX('target')];
    if (low === high || Math.abs(s - t) <= 1) return null;
    return Math.abs(x - s) < Math.abs(x - t) ? 'start' : 'target';
  }

  /** Posouvání úchytu ukazatelem a klávesami. */
  bind(own, t) {
    const grab = (key, x) => {
      this.grabOffset = x - this.thumbX(key);
      this.drag = { key, value: this.card.values[key] };
    };
    const move = (e) => {
      const { key } = this.drag;
      // úchyt startu je zanořený vpravo od hrany vyplnění, úchyt cíle vlevo
      const sign = key === 'start' ? -1 : 1;
      const rect = this.card.stage.getBoundingClientRect();
      const { min, max } = this.card.values;
      // rect může být zmenšený transformací (dialog, editor)
      const scale = rect.width / this.card.stage.clientWidth || 1;
      const x = (e.clientX - this.grabOffset - rect.left) / scale + sign * this.inset;
      const p = (x - INSET) / (this.card.labels.width - 2 * INSET);
      const { lo, hi, snap } = this.controls[key].range;
      const value = clamp(snap(min + p * (max - min)), lo, hi);
      this.drag = { key, value, moved: true };
      this.card.values[key] = value;
      this.card.labels.update();
    };
    t.addEventListener('pointerdown', (e) => {
      t.setPointerCapture(e.pointerId);
      const key = this.pick(own, e.clientX);
      if (key) grab(key, e.clientX);
      else this.drag = { key: null };
      this.drag.x = e.clientX;
    });
    t.addEventListener('pointermove', (e) => {
      if (!this.drag || !t.hasPointerCapture(e.pointerId)) return;
      if (!this.drag.moved) {
        // jako v HA: úchyt se pohne až po 10 px do strany, svislý tah posouvá stránku
        const { key, x } = this.drag;
        if (Math.abs(e.clientX - x) < 10) return;
        if (!key) grab(e.clientX < x ? 'start' : 'target', x);
      }
      move(e);
    });
    t.addEventListener('pointerup', () => {
      const drag = this.drag;
      this.drag = null;
      if (!drag?.key) return;
      // šipky na klávesnici pak ovládají úchyt, který se opravdu posunul
      if (drag.key !== own) this.thumbs[drag.key].focus({ preventScroll: true });
      if (!drag.moved) return this.card.update();
      // druhý bod se mohl během tažení změnit, meze se berou z posledních stavů
      this.card.update();
      const { lo, hi } = this.controls[drag.key].range;
      this.commit(drag.key, clamp(drag.value, lo, hi));
    });
    t.addEventListener('pointercancel', () => {
      this.drag = null;
      this.card.update();
    });
    // jako slider v HA: klávesy hodnotu jen posouvají, odešle se až po puštění klávesy
    const pressed = (e) => {
      const { lo, hi, step } = this.controls[own].range;
      const now = this.card.values[own];
      const page = Math.max(step, (this.card.values.max - this.card.values.min) / 10);
      return {
        ArrowLeft: now - step,
        ArrowDown: now - step,
        ArrowRight: now + step,
        ArrowUp: now + step,
        PageDown: now - page,
        PageUp: now + page,
        Home: lo,
        End: hi,
      }[e.key];
    };
    const release = () => {
      if (!this.drag?.keys || this.drag.key !== own) return;
      const { value } = this.drag;
      this.drag = null;
      this.card.update();
      const { lo, hi } = this.controls[own].range;
      this.commit(own, clamp(value, lo, hi));
    };
    t.addEventListener('keydown', (e) => {
      const next = pressed(e);
      if (next === undefined || (this.drag && !this.drag.keys)) return;
      e.preventDefault();
      const { lo, hi, snap } = this.controls[own].range;
      const value = clamp(snap(next), lo, hi);
      this.drag = { key: own, value, keys: true };
      this.card.values[own] = value;
      this.card.labels.update();
    });
    t.addEventListener('keyup', (e) => {
      if (pressed(e) !== undefined) release();
    });
    t.addEventListener('blur', release);
  }

  /** Odešle hodnotu entitě bodu. */
  commit(key, value) {
    const { entity, service, key: field } = this.controls[key].info;
    const st = this.card.hass.states[entity];
    const actual = this.card.read(this.card.sources[key]);
    clearTimeout(this.timers[key]);
    if (!st || value === actual) {
      this.pending[key] = null;
      return this.card.update();
    }
    // drží zvolenou hodnotu, než ji entita potvrdí
    this.pending[key] = value;
    const revert = () => {
      this.pending[key] = null;
      this.card.update();
    };
    this.timers[key] = setTimeout(revert, 10000);
    const [domain, name] = service.split('.');
    this.card.hass.callService(domain, name, { entity_id: entity, [field]: value }).catch(revert);
    this.card.update();
  }
}

/*
 * Funkce, které v šabloně zastoupí ty z HA a berou hodnoty z proměnné past ({ now, entities }). Co v ní chybí, čtou z HA:
 * podle toho se pozná, že výsledek nepatří do dané chvíle, a zahodí se.
 */
const PAST_MACROS = Object.entries({
  now: ['', '{% do returns(past.now | as_datetime | as_local) %}'],
  utcnow: ['', '{% do returns(past.now | as_datetime) %}'],
  states: [
    'entity_id, rounded=none, with_unit=false',
    `{% if entity_id not in past.entities %}{% do returns(states(entity_id)) %}{% else %}
    {%- set e = past.entities[entity_id] %}
    {%- set short = with_unit if rounded is none else rounded %}
    {%- set text = ('{:z.' ~ e.precision ~ 'f}').format(e.state | float) if short and e.precision is not none and e.state | is_number else e.state %}
    {%- do returns(text ~ ' ' ~ e.unit if with_unit and e.unit else text) %}{% endif %}`,
  ],
  has_value: ['entity_id', "{% do returns(past__states(entity_id) not in ['unknown', 'unavailable']) %}"],
  is_state: [
    'entity_id, state',
    '{% do returns(past__states(entity_id) in ([state] if state is string else state)) %}',
  ],
  state_attr: [
    'entity_id, name',
    `{% if name in (past.entities.get(entity_id) or {}).get('attributes', {}) %}
    {%- do returns(past.entities[entity_id].attributes[name]) %}{% else %}{% do returns(state_attr(entity_id, name)) %}{% endif %}`,
  ],
  is_state_attr: ['entity_id, name, value', '{% do returns(past__state_attr(entity_id, name) == value) %}'],
  // states.sensor.x a states['sensor.x']
  object: [
    'entity_id',
    `{% if entity_id not in past.entities %}{% do returns(states[entity_id]) %}{% else %}
    {%- set e = past.entities[entity_id] %}
    {%- set times = dict(last_changed=e.changed | as_datetime, last_updated=e.updated | as_datetime) if e.changed else {} %}
    {%- do returns(dict(e.object, state_with_unit=past__states(entity_id, with_unit=true), **times)) %}{% endif %}`,
  ],
  today_at: [
    "time_str=''",
    `{% set parts = (time_str or '0:0').split(':') %}
    {%- do returns(past__now().replace(hour=parts[0] | int, minute=parts[1] | int, second=(parts[2] if parts | length > 2 else 0) | int, microsecond=0)) %}`,
  ],
  // text sestaví HA podle současného času, datum se proto posune o dobu, která od té chvíle uplynula
  time_since: [
    'value, precision=1',
    `{% if value is not datetime %}{% do returns(value) %}{% else %}
    {%- set date = value if value.tzinfo else value | as_local %}
    {%- set shift = as_timestamp(utcnow()) - past.now %}
    {%- do returns(date if past__now() < date else time_since((as_timestamp(date) + shift) | as_datetime, precision)) %}{% endif %}`,
  ],
  time_until: [
    'value, precision=1',
    `{% if value is not datetime %}{% do returns(value) %}{% else %}
    {%- set date = value if value.tzinfo else value | as_local %}
    {%- set shift = as_timestamp(utcnow()) - past.now + 0.001 %}
    {%- do returns(date if past__now() > date else time_until((as_timestamp(date) + shift) | as_datetime, precision)) %}{% endif %}`,
  ],
  relative_time: ['value', '{% do returns(past__time_since(value)) %}'],
})
  .map(
    ([name, [args, body]]) =>
      `{%- macro macro_past__${name}(${args}${args && ', '}returns=none) %}${body}{% endmacro %}{% set past__${name} = macro_past__${name} | as_function -%}`,
  )
  .join('');

const PAST_NAMES =
  'now|utcnow|states|has_value|is_state|state_attr|is_state_attr|today_at|relative_time|time_since|time_until';
const inPast = (pattern) => new RegExp(pattern.replace('NAME', `(${PAST_NAMES})`), 'g');
const PAST_FILTER = inPast('\\|\\s*NAME\\b(\\s*\\(\\s*(?!\\)))?');
const PAST_TEST = inPast('\\bis(\\s+not)?\\s+NAME\\b(\\s*\\(\\s*(?!\\)))?');
const PAST_CALL = inPast('(^|[^\\w.])NAME(?=\\s*\\()');

// funkce, které čtou současnost a zpětně je nahradit nejde: neví se, které entity tehdy do skupiny, oblasti nebo štítku patřily,
// nebo historie potřebný údaj nemá
const PRESENT_NAMES =
  'expand|closest|distance|state_translated|state_attr_translated|area_entities|device_entities|floor_entities' +
  '|label_entities|integration_entities|issue|issues|config_entry_attr';

const PRESENT_CALL = new RegExp(
  `(?:(?:^|[^\\w.])(${PAST_NAMES}|${PRESENT_NAMES})(?=\\s*\\()|\\|\\s*(${PRESENT_NAMES})\\b)`,
  'g',
);
const PAST_NAME = new RegExp(`^(['"])(${PAST_NAMES})\\1$`);

/**
 * Šablona přepsaná tak, aby počítala s hodnotami z proměnné past (text). missing = funkce, které zpětně spočítat nejdou,
 * imports = používá makra z jiného souboru, relative = současný čas v ní čtou jen funkce výš, které ho samy převedou.
 */
const pastTemplate = (template) => {
  const missing = new Set();
  let imports = false;
  let rest = '';
  const text = template
    .split(/({{[^]*?}}|{%[^]*?%}|{#[^]*?#})/)
    .map((part) => {
      if (!/^{[{%]/.test(part)) return part;
      const texts = [];
      const keep = (value) => `\u0001${texts.push(value) - 1}\u0002`;
      const code = part
        .replace(/'(?:\\[^]|[^'\\])*'|"(?:\\[^]|[^"\\])*"/g, keep)
        .replace(
          /\bstates\.(\w+)\.(\w+)\.attributes(?:\.(\w+)|\[(\u0001\d+\u0002)\])/g,
          (_, domain, name, key, quoted) =>
            `past__state_attr(${keep(`'${domain}.${name}'`)}, ${quoted || keep(`'${key}'`)})`,
        )
        .replace(/\bstates\.(\w+)\.(\w+)/g, (_, domain, name) => `past__object(${keep(`'${domain}.${name}'`)})`)
        .replace(/\bstates\[([^[\]]+)\]/g, 'past__object($1)')
        .replace(/\b(map|select|reject)\(\s*\u0001(\d+)\u0002/g, (whole, filter, i) => {
          const name = PAST_NAME.exec(texts[i])?.[2];
          return name ? `${filter}(${keep("'apply'")}, past__${name}` : whole;
        })
        .replace(PAST_FILTER, (_, name, open) => `| apply(past__${name}${open ? ', ' : ')'}`)
        .replace(/(\| apply\(past__\w+\))\s*\(\s*\)/g, '$1')
        .replace(PAST_TEST, (_, not = '', name, open) => `is${not} apply(past__${name}${open ? ', ' : ')'}`)
        .replace(PAST_CALL, '$1past__$2');
      for (const m of code.matchAll(PRESENT_CALL)) missing.add(m[1] || m[2]);
      if (/(^|[^\w.])states\b/.test(code)) missing.add('states');
      // filtr nebo test předaný jménem, třeba selectattr('entity_id', 'is_state', 'on')
      for (const m of code.matchAll(/\b(?:map|select|reject|selectattr|rejectattr)\(([^()]*)/g)) {
        for (const [, i] of m[1].matchAll(/\u0001(\d+)\u0002/g)) {
          const name = texts[i].slice(1, -1);
          if (`${PAST_NAMES}|${PRESENT_NAMES}`.split('|').includes(name)) missing.add(name);
        }
      }
      imports = imports || /^{%[-+]?\s*(import|from|include|extends)\b/.test(code);
      rest += code;
      return code.replace(/\u0001(\d+)\u0002/g, (_, i) => texts[i]);
    })
    .join('');
  if (/past__object/.test(rest))
    for (const [, name] of rest.matchAll(/\.(last_reported|context|name)\b/g)) missing.add(name);
  const relative =
    !imports &&
    /past__(relative_time|time_since|time_until)\b/.test(rest) &&
    !/(^|[^\w.])(now|utcnow|today_at|relative_time|time_since|time_until)\b/.test(rest);
  return { text: PAST_MACROS + text, missing: [...missing], imports, relative };
};

/** Jeden výsledek šablony z HA: { result, listeners } nebo { error }. S past se počítá zpětně. */
const renderOnce = (hass, template, past) =>
  new Promise((resolve) => {
    const done = (msg) => {
      resolve(msg);
      sub
        .then((off) => off())
        .catch(() => {
          /* odběr nevznikl nebo je spojení zavřené */
        });
    };
    const sub = hass.connection.subscribeMessage(
      (msg) => {
        if (!('error' in msg) || msg.level === 'ERROR') done(msg);
      },
      {
        type: 'render_template',
        template,
        variables: { user: hass.user?.name, past },
        strict: true,
        report_errors: true,
      },
    );
    sub.catch((e) => done({ error: e.message }));
  });

/** Zpětný výsledek platí, jen když šablona nesáhla na žádný současný stav ani čas. */
const isPast = ({ error, listeners: l }, relative) =>
  error === undefined && !(l.all || (l.time && !relative) || l.domains.length || l.entities.length);

/** Entity, na kterých záleží výsledek šablony: ty, které HA sleduje (tracked), a ty, které jsou v ní napsané. */
const templateIds = (hass, template, tracked = []) =>
  [...new Set([...tracked, ...(template.match(/\b[a-z_]+\.\w+/g) || [])])].filter((id) => id in hass.states);

/** Entita pro zpětný výpočet: stav a atributy ze záznamu, jednotka a zaokrouhlení ze současnosti (historie je nemá). */
const pastEntity = (hass, id, { s: state, a: attributes, t: updated, changed }) => {
  const now = hass.states[id].attributes;
  // atributy, které HA do historie neukládá, by v objektu entity chyběly bez upozornění
  const complete = attributes && Object.keys(now).every((name) => name in attributes);
  return {
    state,
    changed,
    updated,
    ...(attributes && { attributes }),
    unit: now.unit_of_measurement ?? null,
    precision: hass.entities?.[id]?.display_precision ?? null,
    object: {
      entity_id: id,
      domain: domainOf(id),
      object_id: id.split('.')[1],
      state,
      ...(complete && { attributes }),
    },
  };
};

/**
 * Připraví jednu stranu slideru a vrátí funkci, která spočítá její rozměry pro danou výšku grafu
 * (size): vrstvy, jejich rozměry (lineOffset = vzdálenost vodorovných čar od hrany patra, height = celková výška patra,
 * edge = jeho vnější hrana), výšku celé strany (extent) a nejvyšší graf, který se na ni vejde (free). Popisky jsou vždy vystředěné na čáře (nebo nad ní); vyšší
 * popisek si vyžádá delší svislici. Krátké svislice vnějších pater mají délku stem, i když graf patro odsune.
 */
const prepareSide = (ctx, lanesBy, intervals, name) => {
  const {
    firstLine,
    labelHalf,
    layerGap,
    lift,
    graph: { graph, overlap },
  } = ctx;
  const tips = overlap === 'tips' ? graph?.columns : null;
  // prázdná vrstva pod určenou vrstvou si drží místo, ostatní prázdné se vynechají
  const kept = Math.max(0, ...intervals.filter((b) => b.layer && b.mode && b.side === name).map((b) => b.layer));
  const lanes = Array.from(lanesBy[name], (l) => l || []).filter((l, n) => l.length || n < kept);
  const side = graph?.[name] || 0;
  const onGraph = (p) => side && p.left < graph.right && p.right > graph.left;
  const part = (p) => {
    p.onGraph = onGraph(p);
    // výšky sloupců, přes které část prvku vede
    p.columns =
      tips && p.onGraph ? tips.filter((c) => c[name] && c.left < p.right && c.right > p.left).map((c) => c[name]) : [];
    p.top = Math.max(0, ...p.columns);
    return p;
  };
  // čáry a popisek prvku; low a high = vzdálenost bližší a vzdálenější hrany od linky patra, gap = mezera od konců sloupců pod ním;
  // stem = délka krátkých svislic, 0 = vedou k slideru a před sloupcem končí
  const partsOf = (b, stem) => {
    if (b.kind === 'point')
      return [part({ left: b.left, right: b.right, low: -b.height / 2, high: b.height / 2, gap: GRAPH.LINE })];
    const low = b.mode === 'online' ? -b.height / 2 : b.mode === 'far' ? b.raise : lift;
    const stems = stem && tips ? [b.x1, b.x2] : [];
    return [
      ...stems.map((x) => part({ left: x - 3, right: x + 3, low: -stem, high: 0, gap: GRAPH.TIP, line: true })),
      part({ left: b.x1 - 3, right: b.x2 + 3, low: 0, high: 0, gap: GRAPH.LINE, line: true }),
      part({ left: b.textLeft, right: b.textRight, low, high: low + b.height, gap: GRAPH.TIP }),
    ];
  };
  const prepared = lanes.map((lane, n) => {
    const spans = lane.filter((b) => b.kind === 'span');
    const pts = lane.filter((b) => b.kind === 'point');
    let lineOffset = spans.length ? (n === 0 ? firstLine : labelHalf) : 0;
    // sdílená vrstva: střed popisku bodu leží na úrovni vodorovné čáry intervalu
    if (spans.length && pts.length) lineOffset = Math.max(lineOffset, ...pts.map((p) => p.height / 2));
    // vysunutý popisek: nad všechny sousední texty v téže vrstvě, které se s ním překrývají vodorovně
    lane
      .filter((b) => b.mode === 'far')
      .forEach((b) => {
        const reach = spans
          .filter((o) => o.mode !== 'far' && o.textLeft < b.textRight && b.textLeft < o.textRight)
          .map((o) => (o.mode === 'online' ? o.height / 2 : lift + o.height));
        b.raise = Math.max(lift, ...reach) + 4;
      });
    const stem = ctx.shortStems && n > 0 ? lineOffset : 0;
    return { lane, spans, pts, lineOffset, stem, parts: new Map(lane.map((b) => [b, partsOf(b, stem)])) };
  });
  // plný překryv: graf využije místo až k nejvzdálenějšímu patru, které nad ním leží
  const outer = prepared.reduce(
    (found, { parts }, n) => ([...parts.values()].some((list) => list.some((p) => p.onGraph)) ? n : found),
    -1,
  );

  const measure = (size) => {
    // o kolik je potřeba část prvku odsunout od slideru, když leží ve vzdálenosti low až high
    const conflict = (p, low, high) => {
      const from = low - p.gap + 0.01;
      const to = high + (p.line ? 2 * GRAPH.TIP : GRAPH.TIP);
      let highest = 0;
      if (GRAPH.ZERO + p.top * size <= from) return 0;
      for (const column of p.columns) {
        const tip = GRAPH.ZERO + column * size;
        if (tip > from && tip < to && tip > highest) highest = tip;
      }
      return highest ? highest + p.gap - low : 0;
    };
    // nejmenší vzdálenost linky od hrany patra (aspoň from), při které prvky graf překrývají jen dovoleným způsobem
    const settle = (items, parts, from, base) => {
      for (let up = from; ;) {
        let more = 0;
        for (const b of items)
          for (const p of parts.get(b)) more = Math.max(more, conflict(p, base + up + p.low, base + up + p.high));
        if (more < 0.01) return up;
        up += more;
      }
    };
    // bez překryvu: všechny popisky i s čarami se jen odsadí o výšku grafu
    const offset = overlap === 'none' && side ? GRAPH.ZERO + side * size : 0;
    let base = GAP + offset;
    let room = Infinity;
    const covered = [];
    const laneSizes = prepared.map(({ lane, spans, pts, lineOffset: least, stem, parts }, n) => {
      if (!lane.length) {
        base += GRAPH.LAYER + layerGap;
        return { lineOffset: 0, height: GRAPH.LAYER, edge: base - layerGap - offset };
      }
      // intervaly patra mají společnou linku, popisek bodu se kvůli grafu posouvá sám
      const lineOffset = spans.length ? settle(spans, parts, least, base) : least;
      pts.forEach((p) => {
        p.level = settle([p], parts, spans.length ? lineOffset : p.height / 2, base);
      });
      if (n === outer)
        room = Math.min(...lane.flatMap((b) => parts.get(b).map((p) => base + (b.level ?? lineOffset) + p.low)));
      const height = Math.max(
        ...lane.map((b) => {
          if (b.kind === 'point') return b.level + b.height / 2;
          return b.mode === 'online'
            ? lineOffset + b.height / 2
            : lineOffset + (b.mode === 'far' ? b.raise : lift) + b.height; // na čáře, nebo nad čárou
        }),
      );
      const edge = base + height - offset; // vnější hrana patra
      if (side) {
        for (const b of lane) {
          const text = parts.get(b).at(-1);
          const from = base + (b.level ?? lineOffset) + text.low;
          covered.push({ left: text.left, right: text.right, low: from, high: from + b.height });
        }
      }
      base += height + layerGap;
      return { lineOffset, height, edge, stem };
    });
    const extent = Math.max(lanes.length ? base - layerGap + 2 : 8, side && GRAPH.ZERO + side * size + 2);
    // nejvyšší graf, který se na tuto stranu vejde
    const free = side ? (Math.min(room - GRAPH.TIP, extent - 2) - GRAPH.ZERO) / side : Infinity;
    // kde nejblíž u slideru smí končit svislice v místě x, která začíná ve vzdálenosti from: nezasáhne do konce sloupce
    const stemEnd = (x, from) =>
      Math.max(
        offset + STEM,
        ...(side && tips ? tips : [])
          .filter((c) => c[name] && c.left - 3 < x && x < c.right + 3)
          .map((c) => GRAPH.ZERO + c[name] * size)
          .filter((tip) => tip < from)
          .map((tip) => tip + GRAPH.TIP),
      );
    return { lanes, laneSizes, extent, free, offset, stemEnd, covered };
  };
  // strana bez grafu vyjde pro každou výšku grafu stejně
  let same;
  return side ? measure : (size) => (same = same || measure(size));
};

// Části prvku: čára intervalu (line), pevný text (text), pohyblivý text nad čárou (movable), vysunutý text (raised).
// Kolize: překrývající se pevné texty, čáry intervalů navzájem a čára intervalu s textem bodu.
// Text přes čáru sousedního intervalu nevadí. Pohyblivé popisky (movable) se rozmisťují v solveLane.
const sharesWidth = (a, b) => a.left < b.right - 1 && b.left < a.right - 1;
const partsClash = (x, y) => {
  if (x.kind === 'movable' || y.kind === 'movable') return false;
  if (x.kind === 'raised' || y.kind === 'raised') {
    return (
      sharesWidth(x, y) &&
      ((x.kind === 'raised' && y.kind === 'raised') ||
        (x.kind === 'text' && !x.ofInterval) ||
        (y.kind === 'text' && !y.ofInterval))
    );
  }
  return sharesWidth(x, y) && !(x.kind !== y.kind && x.ofInterval && y.ofInterval);
};
const clash = (o, c) => o.parts.some((x) => c.parts.some((y) => partsClash(x, y)));

/**
 * Rozmístí pohyblivé popisky úzkých intervalů v jednom patře: každý začíná na středu, a když koliduje
 * s pevným textem nebo se sousedem, posune se jen o nutnou vzdálenost, nejdál ke kraji svého intervalu.
 * Vrací Map(popisek → [levá hrana, levá hrana bez kolizí]), nebo null, když to nejde.
 */
const solveLane = (ctx, items, tight) => {
  const { width, edgePad, spacing, wallLeft, wallRight } = ctx;
  const EPS = 0.01;
  // at = levá hrana popisku, smí být mezi min a max
  const lifted = items
    .filter((b) => b.mode === 'lift')
    .sort((a, b) => a.anchor - b.anchor)
    .map((block) => {
      let min = Math.max(wallLeft, block.x2 - edgePad - block.width);
      let max = Math.min(wallRight - block.width, block.x1 + edgePad);
      const centered = block.anchor - block.width / 2;
      if (min > max) {
        min = clamp(centered, 0, Math.max(0, width - block.width));
        max = min;
      }
      const ideal = clamp(centered, min, max);
      if (tight) {
        min = Math.max(min, ideal - 8);
        max = Math.min(max, ideal + 8);
      }
      return { block, width: block.width, min, max, ideal, at: ideal };
    });
  if (!lifted.length) return new Map();
  const fixed = items
    .filter((b) => b.kind === 'point' || b.mode === 'online')
    .map((b) => (b.kind === 'point' ? { left: b.left, right: b.right } : { left: b.textLeft, right: b.textRight }));
  const hits = (label, text) =>
    label.at < text.right + TEXT_GAP - EPS && text.left - TEXT_GAP < label.at + label.width - EPS;

  /** Posune popisek na bližší stranu textu, se kterým koliduje; false = nevejde se ani na jednu. */
  const avoid = (label, text) => {
    const free = [text.left - TEXT_GAP - label.width, text.right + TEXT_GAP].filter(
      (x) => x >= label.min - EPS && x <= label.max + EPS,
    );
    if (!free.length) return false;
    label.at = free.reduce((a, b) => (Math.abs(a - label.at) <= Math.abs(b - label.at) ? a : b));
    return true;
  };
  /** Rozdělí chybějící místo mezi dva sousedy napůl; co jeden nemůže, vezme druhý. false = místo není. */
  const pushApart = (before, after, missing) => {
    const roomBefore = before.at - before.min;
    const roomAfter = after.max - after.at;
    if (roomBefore + roomAfter < missing - EPS) return false;
    let byBefore = Math.min(missing / 2, roomBefore);
    let byAfter = Math.min(missing / 2, roomAfter);
    const rest = missing - byBefore - byAfter;
    if (rest > 0) {
      const extra = Math.min(rest, roomBefore - byBefore);
      byBefore += extra;
      byAfter += Math.min(rest - extra, roomAfter - byAfter);
    }
    before.at -= byBefore;
    after.at += byAfter;
    return true;
  };

  for (let pass = 0; pass < 24; pass++) {
    let changed = false;
    for (const label of lifted) {
      for (const text of fixed) {
        if (!hits(label, text)) continue;
        if (!avoid(label, text)) return null;
        changed = true;
      }
    }
    for (let i = 0; i < lifted.length - 1; i++) {
      const [before, after] = [lifted[i], lifted[i + 1]];
      const missing = before.at + before.width + spacing - after.at;
      if (missing <= EPS) continue;
      if (!pushApart(before, after, missing)) return null;
      changed = true;
    }
    if (!changed) break;
  }
  const solved = lifted.every(
    (label, i) =>
      label.at >= label.min - EPS &&
      label.at <= label.max + EPS &&
      !fixed.some((text) => hits(label, text)) &&
      (i === lifted.length - 1 || label.at + label.width + spacing <= lifted[i + 1].at + EPS),
  );
  return solved ? new Map(lifted.map(({ block, at, ideal }) => [block, [at, ideal]])) : null;
};

/** Místa ve vrstvě, kam se popisek intervalu b vejde aspoň zkrácený, od nejlepšího. */
const freeSpots = (ctx, lane, b) => {
  const { edgePad, wallLeft, wallRight } = ctx;
  // volná místa mezi texty vrstvy
  const gaps = [];
  let from = wallLeft;
  for (const [l, e] of [
    ...lane.map((o) => [o.textLeft - TEXT_GAP, o.textRight + TEXT_GAP]).sort((x, y) => x[0] - y[0]),
    [wallRight, wallRight],
  ]) {
    if (l > from) gaps.push([from, l]);
    from = Math.max(from, e);
  }
  const min = Math.min(b.width, ctx.minWidth);
  // na čáře mezi svislicemi, jinak nad čárou, kde smí přesahovat kraje intervalu
  return [
    ...gaps
      .map(([l, e]) => [Math.max(l, b.x1 + edgePad), Math.min(e, b.x2 - edgePad)])
      .map(([l, e]) => ({ mode: 'online', kind: 'text', width: Math.min(b.width, e - l), lo: l, hi: e })),
    ...gaps.map(([l, e]) => {
      const w = Math.min(b.width, e - l);
      return {
        mode: 'lift',
        kind: 'movable',
        width: w,
        lo: Math.max(l, b.x2 - edgePad - w),
        hi: Math.min(e, b.x1 + edgePad + w),
      };
    }),
  ]
    .filter((o) => o.width >= min && o.hi - o.lo >= o.width - 0.01)
    .sort((x, y) => (x.mode === y.mode ? y.width - x.width : x.mode === 'online' ? -1 : 1));
};

/**
 * Umístění do pater (vrstev) nad / pod sliderem. Strany jsou už určené (item.side).
 * Intervaly se osazují od nejširších k nejužším. Popisek intervalu:
 *  1. vejde se mezi svislice: na střed na čáru
 *  2. úzký: nad čárou na střed, a když koliduje s jinými texty, posune se jen tolik, kolik je nutné
 *     (stejně jako popisky bodů); nejdál ke kraji intervalu
 *  3. nejde-li to, další patro
 * Interval s určenou vrstvou v ní zůstane: osazuje se první, ostatní mu uhnou, a co se nevejde, se zkrátí nebo skryje.
 * Varianty, mezi kterými se vybírá podle ceny:
 *  nest  - vnější (obalující) interval je dál od slideru než to, co obaluje; bez nest se pořadí může prohodit
 *  tight - popisek se smí posunout do strany jen málo, jinak jde do dalšího patra
 *  far   - úzký interval smí popisek vysunout nad texty sousedů místo přechodu do dalšího patra
 */
const placeInLanes = (ctx, points, intervals, { far, nest, tight }) => {
  const lanesBy = { above: [], below: [] };
  // každá varianta začíná z výchozích poloh, jinak by ji ovlivnily posuny z předchozí
  intervals.forEach((i) => {
    i.mode = null;
    placeBlock(ctx, i);
  });

  /** Způsoby, jak může být popisek umístěný (viz výš), od nejlepšího. */
  const modesFor = (b) => {
    if (b.kind === 'point')
      return [
        {
          mode: 'point',
          textLeft: b.left,
          textRight: b.right,
          parts: [{ kind: 'text', left: b.left, right: b.right, ofInterval: false }],
        },
      ];
    const [left, right] = bounds(b);
    const option = (mode, k) => ({
      mode,
      textLeft: left,
      textRight: right,
      parts: [
        { kind: 'line', left: b.x1, right: b.x2, ofInterval: true },
        { kind: k, left, right, ofInterval: true },
      ],
    });
    if (b.fits) return [option('online', 'text')];
    return far ? [option('lift', 'movable'), option('far', 'raised')] : [option('lift', 'movable')];
  };

  /** Zapíše polohy, které vrátila solveLane. */
  const apply = (map) =>
    map.forEach(([p, ideal], b) => {
      b.textLeft = p;
      b.textRight = p + b.width;
      b.center = p + b.width / 2;
      b.idealCenter = ideal + b.width / 2;
    });

  const placedSpans = (side) => intervals.filter((o) => o.mode && o.side === side);
  /** Nejbližší patro, do kterého se interval vejde. */
  const find = (b, side) => {
    const inner = nest && b.kind === 'span' ? placedSpans(side).filter((o) => isInside(o, b)) : [];
    for (let i = Math.max(b.floor || 0, inner.length ? Math.max(...inner.map((o) => o.lane)) + 1 : 0); ; i++) {
      const lane = lanesBy[side][i] || [];
      for (const m of modesFor(b)) {
        if (lane.some((o) => clash(o, m))) continue;
        Object.assign(b, { mode: m.mode, textLeft: m.textLeft, textRight: m.textRight }); // dočasně kvůli kontrole pohyblivých popisků
        const pos = solveLane(ctx, [...lane, b], tight);
        b.mode = null;
        if (pos) return { side, lane: i, option: m, position: pos };
      }
    }
  };
  /**
   * Místo v určené vrstvě, nebo null, když se tam interval nevejde ani zkrácený. Vodorovná čára smí vést za popisky bodů
   * (kreslí se jen mezi nimi), nesmí se ale překrývat s čárou jiného intervalu.
   */
  const findFixed = (b) => {
    const lane = lanesBy[b.side][b.layer - 1] || [];
    if (lane.some((o) => o.kind === 'span' && sharesWidth({ left: b.x1, right: b.x2 }, { left: o.x1, right: o.x2 })))
      return null;
    const attempt = (m) => {
      Object.assign(b, { mode: m.mode, textLeft: m.textLeft, textRight: m.textRight });
      const pos = solveLane(ctx, [...lane, b], tight);
      b.mode = null;
      return pos && { side: b.side, lane: b.layer - 1, option: m, position: pos };
    };
    for (const m of modesFor(b)) {
      const found = !lane.some((o) => clash(o, { parts: [m.parts[1]] })) && attempt(m);
      if (found) return found;
    }
    const line = { kind: 'line', left: b.x1, right: b.x2, ofInterval: true };
    for (const { mode, kind: k, width: w, lo, hi } of freeSpots(ctx, lane, b)) {
      const textLeft = clamp(b.anchor - w / 2, lo, Math.max(lo, hi - w));
      b.width = w;
      const found = attempt({
        mode,
        textLeft,
        textRight: textLeft + w,
        parts: [line, { kind: k, left: textLeft, right: textLeft + w, ofInterval: true }],
      });
      if (found) {
        b.center = textLeft + w / 2;
        b.cutWidth = w < b.fullWidth ? w : 0;
        return found;
      }
      b.width = b.fullWidth;
    }
    return null;
  };
  /** Zařadí prvek do patra. */
  const commit = (b, best) => {
    Object.assign(b, {
      mode: best.option.mode,
      textLeft: best.option.textLeft,
      textRight: best.option.textRight,
      parts: best.option.parts,
      side: best.side,
      lane: best.lane,
    });
    (lanesBy[best.side][best.lane] = lanesBy[best.side][best.lane] || []).push(b);
    if (best.position) apply(best.position);
  };
  const remove = (b) => {
    const lane = lanesBy[b.side][b.lane];
    lane.splice(lane.indexOf(b), 1);
    b.mode = null;
  };
  const placeItem = (b) => {
    commit(b, find(b, b.side));
    // širší (vnější) interval je vždy dál od slideru než intervaly, které obaluje
    for (const o of nest ? placedSpans(b.side) : []) {
      if (!o.layer && isInside(b, o) && o.lane <= b.lane) {
        remove(o);
        placeItem(o);
      }
    }
  };

  // body jsou vždy v prvním patře u slideru, takže na jedné straně mají stejnou vzdálenost od slideru
  points.forEach((p) => commit(p, { side: p.side, lane: 0, option: modesFor(p)[0] }));
  // nejnižší patro intervalu = hloubka vnoření mezi intervaly téže strany
  for (const side of ['above', 'below']) {
    const items = intervals.filter((b) => b.side === side).sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));
    items.forEach((b) => {
      const kids = items.filter((o) => o !== b && isInside(o, b));
      b.floor = b.layer ? b.layer - 1 : nest && kids.length ? 1 + Math.max(...kids.map((o) => o.floor)) : 0;
    });
  }
  // určené vrstvy od nejužších: kde se čáry překrývají, zmizí širší interval, stejně jako při pevné výšce karty
  const hidden = intervals
    .filter((b) => b.layer)
    .sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1))
    .filter((b) => {
      const place = findFixed(b);
      if (place) commit(b, place);
      return !place;
    });
  intervals
    .filter((b) => !b.layer)
    .sort((a, b) => b.x2 - b.x1 - (a.x2 - a.x1))
    .forEach(placeItem);

  return { lanesBy, hidden };
};

/** Body, které se vždy ukážou; min a max jim ustoupí. */
const PRIORITY = ['start', 'current', 'target'];

/**
 * Odsune sousední popisky od sebe tak, aby se nepřekrývaly (mezera spacing) a součet čtverců posunů ze
 * středů byl nejmenší. Je to izotonická regrese (PAVA): každý popisek se posune jen o nutné minimum,
 * prostřední zůstane uprostřed a krajní se vysunou do stran. Popisky jsou seřazené podle polohy.
 */
const spread = (ctx, pri) => {
  if (pri.length < 2) return;
  const s = [0];
  pri.slice(1).forEach((b, i) => s.push(s[i] + (pri[i].width + b.width) / 2 + ctx.spacing));
  const merged = [];
  pri.forEach((b, i) => {
    merged.push({ sum: b.center - s[i], n: 1, from: i, to: i });
    for (let m = merged.length; m > 1; m = merged.length) {
      const [p1, p2] = [merged[m - 2], merged[m - 1]];
      if (p1.sum / p1.n <= p2.sum / p2.n) break;
      merged.splice(m - 2, 2, { sum: p1.sum + p2.sum, n: p1.n + p2.n, from: p1.from, to: p2.to });
    }
  });
  merged.forEach((m) => {
    for (let i = m.from; i <= m.to; i++) pri[i].center = m.sum / m.n + s[i];
  });
  // řetěz nesmí přesáhnout okraje karty
  const first = pri[0];
  const last = pri[pri.length - 1];
  const shift =
    first.center - first.width / 2 < 0
      ? -(first.center - first.width / 2)
      : Math.min(0, ctx.width - (last.center + last.width / 2));
  pri.forEach((b) => {
    b.center += shift;
  });
};

/** Kolikrát musí být popisek delší než jeho soused, aby se kvůli němu zkrátil. */
const LONG = 1.5;

/**
 * Odsune popisky od sebe a hlídá, aby dlouhý popisek nevytlačil souseda mimo jeho svislici: místo toho se
 * zkrátí. Nejvýš o vzdálenost obou bodů (popisky bodů u sebe se tedy jen odsouvají), nejvýš na polovinu a vždy
 * zůstane aspoň LONG x širší než vytlačený soused (podobně dlouhé popisky se nezkracují).
 */
const separate = (ctx, pri) => {
  spread(ctx, pri);
  // zkrácení posune souseda jen o část své délky (zbytek si rozdělí ostatní), proto po krocích
  for (let step = 0; step < 30; step++) {
    let cut = null;
    pri.forEach((b, i) => {
      const over = Math.abs(b.center - b.anchor) - (b.width / 2 - ctx.overhang);
      if (over < 0.5) return;
      const dir = b.center > b.anchor ? -1 : 1; // strana, ze které je popisek vytlačený
      for (let j = i + dir; pri[j]; j += dir) {
        const near = pri[j - dir];
        const o = pri[j];
        if (Math.abs(near.center - o.center) - (near.width + o.width) / 2 > ctx.spacing + 0.5) break; // dál už se nedotýkají
        const by = Math.min(
          over,
          o.width - Math.max(LONG * b.width, o.fullWidth / 2, o.fullWidth - Math.abs(o.anchor - b.anchor)),
        );
        if (by >= 0.5 && (!cut || o.width > cut.o.width)) cut = { o, by };
      }
    });
    if (!cut) return;
    cut.o.width -= cut.by;
    cut.o.cutWidth = cut.o.width;
    pri.forEach((b) => placeBlock(ctx, b));
    spread(ctx, pri);
  }
};

/**
 * Kolize bodů na jedné straně. Body start, current a target (priorita) se vždy ukážou a plynule se
 * odsouvají od sebe, každý jen tolik, kolik je třeba; příliš dlouhý se přitom zkrátí. Min a max
 * se nejdřív zkrátí na zbývající místo a když je ho málo, skryjí. Vrací skryté body.
 */
const resolvePoints = (ctx, points) => {
  const { minWidth } = ctx;
  const hidden = new Set();
  const squeeze = (p, q) => {
    const [pl, pr] = bounds(p);
    const [ql, qr] = bounds(q);
    const toLeft = p.anchor <= q.anchor;
    const avail = toLeft ? ql - 4 - pl : pr - qr - 4;
    const left = toLeft ? pl : pr - avail;
    if (avail < minWidth || p.anchor < left + 4 || p.anchor > left + avail - 4) return false;
    p.cutWidth = avail;
    p.width = avail;
    p.center = toLeft ? pl + p.width / 2 : pr - p.width / 2;
    return true;
  };
  for (const side of ['above', 'below']) {
    const on = points.filter((p) => p.side === side);
    const pri = on.filter((p) => PRIORITY.includes(p.key)).sort((a, b) => a.anchor - b.anchor);
    separate(ctx, pri);
    for (const p of on.filter((o) => !PRIORITY.includes(o.key))) {
      for (const q of pri) {
        if (collide(p, q) && !squeeze(p, q)) {
          hidden.add(p);
          break;
        }
      }
    }
  }
  return hidden;
};

/**
 * Body uhnou do stran intervalům s určenou první vrstvou: v nejširší mezeře mezi popisky bodů se sousedé odsunou jen
 * o tolik, kolik popisku intervalu chybí. Svislice bodu přitom zůstane pod jeho popiskem. Nejdřív dostane každý interval
 * místo aspoň na zkrácený popisek, potom od nejužšího na celý; co už některý má, mu další nevezme.
 */
const makeRoom = (ctx, points, intervals) => {
  const first = intervals.filter((b) => b.layer === 1).sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));
  const edge = 2 + TEXT_GAP;
  const lowest = new Map(); // kam nejdál doleva smí levá hrana bodu kvůli místu intervalu před ním
  const highest = new Map(); // totéž pro pravou hranu a interval za ním
  for (const [b, width] of [
    ...first.map((o) => [o, Math.min(o.width, ctx.minWidth)]),
    ...first.map((o) => [o, o.width]),
  ]) {
    const on = points.filter((p) => p.side === b.side).sort((x, y) => x.center - y.center);
    const [from, to] = b.fits
      ? [b.x1 + ctx.edgePad, b.x2 - ctx.edgePad]
      : [b.x2 - ctx.edgePad - b.width, b.x1 + ctx.edgePad + b.width];
    const start = (p) => Math.max(from, p ? bounds(p)[1] + edge : from);
    const end = (q) => Math.min(to, q ? bounds(q)[0] - edge : to);
    const slots = [null, ...on]
      .map((p, i) => {
        const q = on[i];
        const [l, e] = [start(p), end(q)];
        if (Math.min(e, b.x2) <= Math.max(l, b.x1) - 2 * ctx.overhang - TEXT_GAP) return null;
        const [before, after] = [on[i - 2], on[i + 1]];
        const left =
          p && l > from
            ? Math.max(
                0,
                bounds(p)[0] -
                  Math.max(
                    feasible(ctx, p, p.anchor)[0],
                    before ? bounds(before)[1] + ctx.spacing : 0,
                    lowest.get(p)?.() ?? 0,
                  ),
              )
            : 0;
        const right =
          q && e < to
            ? Math.max(
                0,
                Math.min(
                  feasible(ctx, q, q.anchor)[1] + q.width,
                  after ? bounds(after)[0] - ctx.spacing : ctx.width,
                  highest.get(q)?.() ?? ctx.width,
                ) - bounds(q)[1],
              )
            : 0;
        return { p, q, left, right, need: Math.max(0, width - (e - l)), room: Math.min(width, e - l + left + right) };
      })
      .filter(Boolean);
    if (!slots.length) continue;
    const { p, q, left, right, need, room } = slots.reduce((x, y) =>
      y.room > x.room || (y.room === x.room && y.need < x.need) ? y : x,
    );
    const byLeft = Math.min(left, Math.max(need / 2, need - right));
    if (p) {
      p.center -= byLeft;
      highest.set(p, () => end(q) - room - edge);
    }
    if (q) {
      q.center += Math.min(right, need - byLeft);
      lowest.set(q, () => start(p) + room + edge);
    }
  }
};

/**
 * Rozloží popisky do vrstev nad a pod sliderem, vybere výšku grafu a spočítá cenu rozložení.
 * Cena je v pixelech: výška karty + čtverce posunů popisků do stran / 20 + čtverce vysunutí nad čáru / 20
 * + 6 za každé prohozené pořadí vnoření + 2 za každé patro navíc - polovina výšky grafu.
 */
const arrange = (ctx, points, intervals, variant) => {
  const {
    lift,
    layerGap,
    graph: { graph, overlap, sizes, layers, cap },
  } = ctx;
  const { lanesBy, hidden } = placeInLanes(ctx, points, intervals, variant);
  const sides = {
    above: prepareSide(ctx, lanesBy, intervals, 'above'),
    below: prepareSide(ctx, lanesBy, intervals, 'below'),
  };
  // vyšší graf je lepší, jen když kvůli němu karta naroste o méně než polovinu rozdílu
  const price = (size) => sides.above(size).extent + sides.below(size).extent - size / 2;
  // výška po vnější hranu daného patra na straně nejvyššího sloupce, jak patra leží bez grafu
  const layered = () => {
    const { laneSizes } = sides[graph.above >= graph.below ? 'above' : 'below'](0);
    const missing = Math.max(0, layers - laneSizes.length);
    const edge =
      (missing ? (laneSizes[laneSizes.length - 1]?.edge ?? GAP - layerGap) : laneSizes[layers - 1].edge) +
      missing * (layerGap + GRAPH.LAYER);
    return Math.min(cap, edge - GRAPH.ZERO + (overlap === 'tips' ? GRAPH.TIP : 0));
  };
  const size =
    graph && layers
      ? layered()
      : sizes.length > 1
        ? sizes.map((x) => [price(x), x]).reduce((a, b) => (b[0] < a[0] ? b : a))[1]
        : sizes[0];
  const above = sides.above(size);
  const below = sides.below(size);
  // jaký díl plochy grafu zakrývají popisky; při plném překryvu se graf ještě protáhne do volného místa
  const cover = () => {
    const drawn =
      overlap === 'full' && !layers && cap === Infinity ? Math.max(size, Math.min(above.free, below.free)) : size;
    let [area, hidden] = [0, 0];
    for (const [name, { covered }] of [
      ['above', above],
      ['below', below],
    ]) {
      for (const c of graph.columns) {
        const top = GRAPH.ZERO + c[name] * drawn;
        area += (c.right - c.left) * c[name] * drawn;
        for (const p of covered) {
          hidden +=
            Math.max(0, Math.min(p.right, c.right) - Math.max(p.left, c.left)) *
            Math.max(0, Math.min(p.high, top) - Math.max(p.low, GRAPH.ZERO));
        }
      }
    }
    return (GRAPH.COVER * hidden) / (area || 1);
  };
  const placed = intervals.filter((b) => b.mode);
  // posun do stran oproti poloze bez kolizí (u intervalů nad čárou a u bodů start, current, target)
  const shifted = [...placed.filter((b) => b.mode === 'lift'), ...points.filter((p) => PRIORITY.includes(p.key))];
  const shift = shifted.reduce((t, b) => t + (b.center - b.idealCenter) ** 2, 0) / 20;
  const raise = placed.filter((b) => b.mode === 'far').reduce((t, b) => t + (b.raise - lift) ** 2, 0) / 20;
  const swaps = placed.reduce(
    (t, o) => t + placed.filter((i) => i.side === o.side && isInside(i, o) && o.lane <= i.lane).length,
    0,
  );
  const depth = [above, below].reduce(
    (t, side) => t + side.lanes.reduce((u, lane, n) => u + n * lane.filter((b) => b.kind === 'span').length, 0),
    0,
  );
  // čára určené vrstvy vedená za popiskem bodu, který není na jejím kraji
  const crossed = placed
    .filter((b) => b.layer === 1)
    .reduce(
      (t, b) => t + points.filter((p) => p.side === b.side && p.anchor > b.x1 + 1 && p.anchor < b.x2 - 1).length,
      0,
    );
  return {
    above,
    below,
    size,
    hidden,
    crossed,
    cover: graph && overlap !== 'none' ? cover() : 0,
    height: above.extent + below.extent,
    cost: Math.round(above.extent + below.extent - (layers ? 0 : size / 2) + shift + raise + 6 * swaps + 2 * depth),
  };
};

const lessCost = (a, b) => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
};

/**
 * Hledá nejlepší rozložení: strany položek s position: auto (body i intervaly najednou) a varianty
 * umisťování. Nejdřív projde kombinace stran se základní variantou, pak na nejlepších kombinacích
 * zkusí ostatní varianty. Mezi řešeními, která nejsou vyšší, pak vybere to, které nejméně zakrývá graf.
 * Výsledek se pamatuje podle klíče (polohy a rozměry popisků); při změně dat zůstane předchozí řešení,
 * dokud není nové znatelně lepší, aby popisky neposkakovaly. S keep se nehledá, použije se předchozí řešení.
 */
const solveLayout = (items, evaluate, variants, cache, key, keep) => {
  const other = { above: 'below', below: 'above' };
  items.forEach((b) => {
    b.side = b.position === 'auto' ? b.defaultSide : b.position;
  });
  const autos = items.filter((b) => b.position === 'auto');
  const set = (flips) =>
    autos.forEach((b, i) => {
      b.side = flips[i] ? other[b.defaultSide] : b.defaultSide;
    });
  if (cache.key === key || (keep && cache.flips?.length === autos.length)) {
    set(cache.flips);
    return cache.variant;
  }
  const all = [];
  const run = (flips, variant) => {
    set(flips);
    const { cost, cover, height } = evaluate(variant);
    const result = { flips, variant, cost, cover, height };
    all.push(result);
    return result;
  };
  const tried = [];
  if (autos.length <= 10) {
    const pop = (m) => {
      let n = 0;
      for (let x = m; x; x &= x - 1) n++;
      return n;
    };
    // při shodě vyhrává výchozí strana a co nejméně přehození (nejdřív se přehazují položky na konci)
    const masks = [...Array(1 << autos.length).keys()].sort((a, b) => pop(a) - pop(b) || b - a);
    masks.forEach((m) =>
      tried.push(
        run(
          autos.map((_, i) => (m >> i) & 1),
          variants[0],
        ),
      ),
    );
  } else {
    // mnoho auto položek: přehazování po jedné i po dvojicích, dokud se cena zlepšuje
    const moves = [];
    autos.forEach((_, i) => {
      moves.push([i]);
      for (let j = i + 1; j < autos.length; j++) moves.push([i, j]);
    });
    tried.push(
      run(
        autos.map(() => 0),
        variants[0],
      ),
    );
    for (let improved = true, pass = 0; improved && pass < 4; pass++) {
      improved = false;
      for (const move of moves) {
        const last = tried[tried.length - 1];
        const next = [...last.flips];
        move.forEach((i) => {
          next[i] ^= 1;
        });
        const r = run(next, variants[0]);
        if (lessCost(r.cost, last.cost)) {
          tried.push(r);
          improved = true;
        }
      }
    }
  }
  tried.sort((a, b) => (lessCost(a.cost, b.cost) ? -1 : lessCost(b.cost, a.cost) ? 1 : 0));
  let best = tried[0];
  for (const t of tried.slice(0, 24)) {
    for (const variant of variants.slice(1)) {
      const r = run(t.flips, variant);
      if (lessCost(r.cost, best.cost)) best = r;
    }
  }
  // popisky mimo graf mají přednost, pokud kvůli nim karta není vyšší a žádný další popisek se nezkrátí
  const total = (r) => r.cost[1] + r.cover;
  const {
    cost: [lost],
    height,
  } = best;
  const allowed = (r) => r.cost[0] <= lost && r.height <= height + 1;
  const pick = () => all.filter(allowed).sort((a, b) => total(a) - total(b));
  if (best.cover) {
    for (const t of pick().slice(0, 8)) variants.forEach((variant) => run(t.flips, variant));
    [best] = pick();
  }
  if (cache.flips && cache.flips.length === autos.length) {
    const prev = run(cache.flips, cache.variant);
    if (prev.cost[0] <= best.cost[0] && total(prev) <= total(best) + 6) best = prev;
  }
  set(best.flips);
  Object.assign(cache, { key, flips: best.flips, variant: best.variant });
  return best.variant;
};

const VARIANTS = [false, true].flatMap((far) =>
  [true, false].flatMap((nest) => [false, true].map((tight) => ({ far, nest, tight }))),
);

/**
 * Najde a vyhodnotí nejlepší rozložení popisků. Strany všech položek s position: auto se hledají společně. Jedna
 * kombinace = strany bodů a intervalů; vyhodnotí se kolize bodů a umístění do vrstev a porovná se cena. Body mají jedinou
 * přednost: jsou vždy v první vrstvě u slideru (na které straně, je jedno).
 * room = plán, do jehož výšky na obou stranách se má rozložení vejít, over = o kolik pixelů ji přesáhlo.
 */
const findLayout = (ctx, measured, intervals, { cache, key, keep, room }) => {
  const all = [...measured, ...intervals];
  const evaluate = (variant) => {
    all.forEach((b) => {
      b.width = b.fullWidth;
      b.cutWidth = 0;
      placeBlock(ctx, b);
    });
    const hidden = resolvePoints(ctx, measured);
    const points = measured.filter((p) => !hidden.has(p));
    makeRoom(ctx, points, intervals);
    points.forEach((p) => {
      const [l, r] = bounds(p);
      p.left = l - 2;
      p.right = r + 2;
    });
    const plan = arrange(ctx, points, intervals, variant);
    // ztráta informace (skrytý nebo zkrácený popisek) má přednost před úpravou rozložení
    plan.hidden.forEach((i) => hidden.add(i));
    const lost = hidden.size * 100 + [...points, ...intervals].filter((b) => b.cutWidth).length + plan.crossed;
    const over = room
      ? ['above', 'below'].reduce((sum, side) => sum + Math.max(0, plan[side].extent - room[side].extent), 0)
      : 0;
    return {
      hidden,
      plan,
      over,
      cost: [lost, plan.cost + 10 * over],
      cover: plan.cover,
      height: room ? over : plan.height,
    };
  };
  // varianty se liší jen u úzkých, vnořených nebo pevně umístěných intervalů; stejný výsledek se nepočítá znovu
  const narrow = intervals.some((b) => !b.fits);
  const loose = narrow || intervals.some((b) => b.layer);
  const nested = intervals.some((o) => intervals.some((b) => isInside(o, b)));
  const known = new Map();
  const score = ({ far, nest, tight }) => {
    const variant = { far: far && narrow, nest: nest || !nested, tight: tight && loose };
    const id = `${VARIANTS.findIndex((v) => v.far === variant.far && v.nest === variant.nest && v.tight === variant.tight)}${all.map((b) => b.side[0]).join('')}`;
    if (!known.has(id)) known.set(id, evaluate(variant));
    return known.get(id);
  };
  return evaluate(solveLayout(all, score, VARIANTS, cache, key, keep));
};

const DAY = 86400;
const ORDER = { DMY: ['day', 'month', 'year'], MDY: ['month', 'day', 'year'], YMD: ['year', 'month', 'day'] };

/** Datum v pořadí z profilu uživatele, oddělovače podle jazyka jako v HA. */
const formatDate = (date, { language, date_format: format }, options) => {
  const formatter = new Intl.DateTimeFormat(format === 'system' ? undefined : language, {
    ...options,
    day: 'numeric',
    month: 'numeric',
  });
  const order = ORDER[format];
  if (!order) return formatter.format(date);
  const parts = formatter.formatToParts(date);
  const last = parts[parts.length - 1];
  const values = order.map((type) => parts.find((p) => p.type === type)?.value).filter(Boolean);
  return values.join(parts.find((p) => p.type === 'literal').value) + (last.type === 'literal' ? last.value : '');
};

const formatTime = (date, { language, time_format: format }, options) =>
  new Intl.DateTimeFormat(format === 'system' ? undefined : language, {
    ...options,
    hour: 'numeric',
    minute: '2-digit',
    ...(format === '12' ? { hourCycle: 'h12' } : format === '24' ? { hourCycle: 'h23' } : {}),
  }).format(date);

/**
 * Čas t (v sekundách) ve formátu a časovém pásmu z profilu uživatele, tak přesně, jak to dává smysl pro graf se sloupci
 * columns: pod minutu na sloupec i sekundy, od jednoho dne na sloupec jen datum. Datum se přidá, když graf neleží celý
 * v dnešním dni, rok, když neleží celý v letošním roce. Všechny sloupce grafu tak mají stejný formát.
 */
const formatMoment = (t, columns, { locale, config }, now = Date.now() / 1000) => {
  const profile = locale || {};
  const timeZone = profile.time_zone === 'server' ? config?.time_zone : undefined;
  const step = Math.max(...columns.map((c) => c.to - c.from)); // krajní sloupce můžou být kratší
  const edges = [columns[0].from, columns[columns.length - 1].to, now].map((s) => new Date(s * 1000));
  const differs = (options) => new Set(edges.map((d) => d.toLocaleDateString('en', { timeZone, ...options }))).size > 1;
  const date = new Date(t * 1000);
  const texts = [];
  if (step >= DAY - 1 || differs())
    texts.push(formatDate(date, profile, { timeZone, ...(differs({ year: 'numeric' }) && { year: 'numeric' }) }));
  if (step < DAY - 1) texts.push(formatTime(date, profile, { timeZone, ...(step < 59.5 && { second: '2-digit' }) }));
  return texts.join(' ');
};

/** Okamžik, ke kterému patří popisky sloupce. */
const middle = (column) => (column.from + column.to) / 2;

/** Hodnoty z historie: co platilo v době, na kterou se v grafu ukazuje. */
class HistoryPopup {
  constructor(card) {
    this.card = card;
    this.view = null; // prvky a popisky; null = hodnoty z historie jsou vypnuté
    this.x = null; // místo v grafu, pro které se hodnoty ukazují
    this.graphTapped = false; // poslední klepnutí patřilo grafu, ne kartě
  }

  /** Hodnoty z historie se právě ukazují. */
  get isOpen() {
    return !!this.view && this.x !== null;
  }

  /** Popisky pro hodnoty z historie: aktuální bod a podle nastavení intervaly, které u něj začínají nebo končí. */
  build(spans, pointBlock, spanBlock) {
    const box = el('div', 'past', this.card.stage);
    box.inert = true;
    const svg = box.appendChild(document.createElementNS(SVG, 'svg'));
    const when = el('div', 'when', box);
    const live = this.card.points.find((p) => p.key === 'current');
    const blocks = live?.show ? [{ ...pointBlock('current', box), live }] : [];
    if (flag(this.card.config.graph.history_intervals, undefined, false)) {
      spans.forEach((i, n) => {
        if ((i.from === 'current') !== (i.to === 'current'))
          blocks.push({ ...spanBlock(i, box), live: this.card.intervals[n] });
      });
    }
    this.view = { box, svg, when, blocks };
    this.x = null;

    // myš ukazuje hodnoty hned, prst až po klepnutí nebo tažení do strany, aby se dala posouvat stránka
    let touch = null;
    this.card.stage.addEventListener('pointerdown', (e) => {
      touch = null;
      if (e.pointerType !== 'touch') return;
      const x = e.target.closest('button') ? null : this.graphX(e);
      if (x === null) return this.hide();
      touch = { id: e.pointerId, x: e.clientX, since: e.timeStamp };
      this.graphTapped = true;
    });
    this.card.stage.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return this.show(this.card.handles.drag ? null : this.graphX(e));
      if (touch?.id !== e.pointerId || (!touch.moved && Math.abs(e.clientX - touch.x) < 10)) return;
      touch.moved = true;
      this.show(this.stageX(e));
    });
    this.card.stage.addEventListener('pointerup', (e) => {
      if (touch?.id !== e.pointerId) return;
      const held = e.timeStamp - touch.since >= 500 && hasAction(this.card.config.hold_action);
      if (!touch.moved && !held) this.show(this.stageX(e));
      touch = null;
    });
    this.card.stage.addEventListener('pointercancel', () => {
      touch = null;
    });
    // prohlížeč klepnutí poblíž ovládacího prvku připíše jemu, klepnutí do grafu ale nesmí posunout úchyt ani spustit akci popisku
    this.card.stage.addEventListener(
      'click',
      (e) => {
        if (this.graphTapped) e.stopPropagation();
      },
      true,
    );
    this.card.stage.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.hide();
    });
  }

  /** Vodorovná poloha ukazatele v kartě; karta může být zmenšená transformací (dialog, editor). */
  stageX(e) {
    const rect = this.card.stage.getBoundingClientRect();
    return (e.clientX - rect.left) / (rect.width / this.card.stage.clientWidth || 1);
  }

  /** Totéž, ale null mimo graf. */
  graphX(e) {
    const inside = Object.values(this.hits).some((hit) => {
      const r = hit.getBoundingClientRect();
      return r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    return inside ? this.stageX(e) : null;
  }

  /** Plochy, ve kterých graf reaguje na ukazatel. */
  placeHits() {
    const { graph, size, plan, ctx } = this.drawn;
    Object.entries(this.hits).forEach(([side, hit]) => {
      const height = graph?.[side] ? GRAPH.ZERO + graph[side] * size : 0;
      Object.assign(hit.style, {
        display: height ? '' : 'none',
        left: `${graph?.left}px`,
        width: `${graph?.right - graph?.left}px`,
        height: `${height}px`,
        top: `${side === 'above' ? plan.above.extent - height : plan.above.extent + ctx.barHeight}px`,
      });
    });
  }

  /** Skryje hodnoty z historie. */
  hide() {
    if (!this.isOpen) return;
    this.x = null;
    this.view.column = null;
    clearTimeout(this.view.timer);
    this.card.stage.classList.remove('history');
    this.card.cardNode.classList.remove('outgrown');
    document.removeEventListener('pointerdown', this.view.outside);
  }

  /** Zahodí načtenou historii entit z popisků; při dalším zobrazení se načte znovu. */
  reset() {
    this.unsubscribe?.forEach((off) => off());
    this.unsubscribe = null;
    this.records = new Map();
    this.results = new Map();
    this.templates = new Map();
  }

  /** Historie entit z popisků se načte až při prvním zobrazení, od začátku historie grafu. */
  load() {
    if (this.unsubscribe) return;
    const plain = new Set();
    const full = new Set(); // entity, u kterých jsou potřeba i atributy
    const { current } = this.card.sources;
    if (current?.entity) (current.attribute ? full : plain).add(current.entity);
    this.view.blocks
      .flatMap((b) => b.rows)
      .forEach(({ cfg }) => {
        if (isTemplate(cfg.value))
          this.template(cfg.value).ids.forEach((id) => (/attr|last_/.test(cfg.value) ? full : plain).add(id));
        else if (cfg.entity) (cfg.attribute ? full : plain).add(cfg.entity);
      });
    // co už je načtené pro graf, se nenačítá znovu
    const drawn = this.card.history.sources().map((s) => s.entity);
    const load = (ids, attributes) => {
      if (!ids.length) return null;
      ids.forEach((id) => this.records.set(id, null));
      return this.card.history.stream(
        ids,
        attributes,
        () => this.card.history.since,
        (records) => {
          ids.forEach((id) =>
            this.records.set(id, mergeHistory(this.records.get(id) || [], records(id), this.card.history.since)),
          );
          if (this.isOpen) this.card.queueUpdate();
        },
        () => {
          ids.forEach((id) => this.records.set(id, []));
          this.card.queueUpdate();
        },
      );
    };
    this.unsubscribe = [
      load(
        [...plain].filter((id) => !full.has(id) && !drawn.includes(id)),
        false,
      ),
      load([...full], true),
    ].filter(Boolean);
  }

  /** Šablona připravená pro zpětný výpočet a entity, které k němu potřebuje. */
  template(template) {
    if (!this.templates.has(template)) this.templates.set(template, pastTemplate(template));
    const ready = this.templates.get(template);
    return {
      ...ready,
      ids: ready.missing.length
        ? []
        : templateIds(this.card.hass, template, this.card.templates.results.get(template)?.entities),
    };
  }

  /** Záznam entity v čase t; undefined = není, null = historie se teprve načítá. */
  recordAt(id, t) {
    const drawn = this.card.history.sources().findIndex((s) => s.entity === id);
    const list = this.records.has(id) ? this.records.get(id) : drawn < 0 ? [] : this.card.history.data?.lists[drawn];
    return list ? recordAt(list, t) : null;
  }

  /**
   * Výsledek šablony v čase t: HA ji spočítá s hodnotami z historie. Když přitom sáhne i na současný stav nebo čas,
   * výsledek do té chvíle nepatří a zahodí se. undefined = nejde spočítat, null = teprve se počítá.
   */
  result(template, t) {
    const { text, missing, relative, ids } = this.template(template);
    if (missing.length) return undefined;
    const now = Math.round(t);
    const key = `${now} ${template}`;
    if (this.results.has(key)) return this.results.get(key);
    const records = ids.map((id) => [id, this.recordAt(id, t)]);
    if (records.some(([, record]) => record === null)) return null;
    // entita, u které není známá doba poslední změny, se šabloně, která ji čte, nepředá
    const known = records.filter(([, record]) => record && (record.changed || !/last_/.test(template)));
    this.view.wanted.push([
      key,
      text,
      relative,
      {
        now,
        entities: Object.fromEntries(known.map(([id, record]) => [id, pastEntity(this.card.hass, id, record)])),
      },
    ]);
    return null;
  }

  async render(key, text, relative, past) {
    const results = this.results;
    if (results.has(key)) return;
    results.set(key, null);
    const msg = await renderOnce(this.card.hass, text, past);
    results.set(key, isPast(msg, relative) ? msg.result : undefined);
    if (results === this.results && this.isOpen) this.show(this.x, true);
  }

  /** Text řádku v čase t: „–“ = hodnota z té doby není známá, „…“ = teprve se načítá. */
  format(cfg, t, column) {
    const { primary, entity, attribute } = cfg;
    const [none, loading] = ['–', '…'];
    const src = primary && this.card.sources[primary];
    const template = src?.template || (isTemplate(cfg.value) && cfg.value);
    if (template) {
      const value = this.result(template, t);
      if (value === undefined) return none;
      if (value === null) return loading;
      if (!src?.template) return asText(value);
      return isNum(value) ? this.card.format.point(primary, Number(value)) : none;
    }
    if (!entity) return this.card.format.row(cfg);
    const st = this.card.hass.states[entity];
    if (!st) return none;
    const text = (state) =>
      this.card.hass.formatEntityState?.(st, state) ?? `${state} ${st.attributes.unit_of_measurement || ''}`;
    if (!primary && !attribute && entity === this.card.config.graph.intensity) {
      // průměr sloupce, aby odpovídal jeho výšce
      const digits = st.state.split('.')[1]?.length || 0;
      const parts = [column.above, -column.below]
        .filter((part) => part)
        .map((part) => text((part * this.drawn.graph.max).toFixed(digits)));
      return parts.join(' / ') || text('0');
    }
    const record = this.recordAt(entity, t);
    if (record === null) return loading;
    const name = src ? src.attribute : attribute;
    const value = name ? record?.a?.[name] : record?.s;
    if (value === undefined || value === null) return none;
    if (src && isNum(value)) return this.card.format.point(primary, Number(value));
    return name ? (this.card.hass.formatEntityAttributeValue?.(st, name, value) ?? String(value)) : text(value);
  }

  /** Ukáže hodnoty z doby, kterou zobrazuje sloupec grafu v místě x; null = skryje je. */
  show(x, redraw = false) {
    const { view, card } = this;
    const { graph, ctx, plan } = this.drawn || {};
    const columns = x === null ? [] : graph?.columns.filter((c) => c.to !== undefined) || [];
    if (!columns.length) return this.hide();
    const off = (c) => Math.abs((c.left + c.right) / 2 - x);
    const column = columns.reduce((a, b) => (off(b) < off(a) ? b : a));
    const opened = this.x === null;
    this.x = x;
    if (!redraw && view.column === column) return;
    view.column = column;
    if (opened) this.open();
    this.load();

    view.wanted = [];
    const live = [plan.above, plan.below].flatMap(({ lanes }) => lanes.flat());
    const shown = this.collect(column, live, opened);
    const found = this.arrange(column, shown, opened);
    view.variant = found.variant;
    found.hidden.forEach((b) => {
      b.node.style.display = 'none';
    });
    const visible = shown.filter((b) => !found.hidden.has(b));

    card.labels.widen(found.ctx, found.plan);
    const barTop = plan.above.extent;
    card.drawing.labels(found.ctx, found.plan, barTop, view.svg);
    this.markColumn(column);
    const height = barTop + ctx.barHeight + plan.below.extent;
    card.cardNode.classList.toggle(
      'outgrown',
      visible.some((b) => b.top < 0 || b.top + b.height > height),
    );
    this.coverLive(live, visible);

    // při rychlém přejíždění se šablony nepočítají pro každý sloupec
    clearTimeout(view.timer);
    const { wanted } = view;
    if (wanted.length) view.timer = setTimeout(() => wanted.forEach((args) => this.render(...args)), 100);
  }

  /** Zbytek karty zprůhlední a klepnutí mimo ni hodnoty skryje. */
  open() {
    this.card.stage.classList.add('history');
    [this.view.variant] = VARIANTS;
    this.view.outside = (e) => {
      if (!e.composedPath().includes(this.card.stage)) this.hide();
    };
    document.addEventListener('pointerdown', this.view.outside);
  }

  /** Vyplní a změří popisky, které se pro sloupec ukážou; aktuální hodnota je přitom v místě sloupce. */
  collect(column, live, opened) {
    const { toX } = this.drawn.ctx;
    const { values, graphMode, sources, labels, hass } = this.card;
    const x = (column.left + column.right) / 2;
    const t = middle(column);
    const current = graphMode.axis === 'time' && sources.current?.entity && this.currentAt(t);
    const shown = this.view.blocks.filter((b) => {
      b.node.style.display = 'none';
      if (opened) b.side = b.live.side;
      if (b.kind === 'point') {
        b.x1 = x;
        b.x2 = x;
        return live.includes(b.live);
      }
      const other = values[b.from === 'current' ? b.to : b.from];
      if (other === null || !hasContent(b) || b.live.dropped) return false;
      [b.x1, b.x2] = [x, toX(other)].sort((p, q) => p - q);
      // interval, který měl tehdy nulovou šířku, se neukazuje
      return !(typeof current === 'number' && Math.abs(toX(current) - toX(other)) < 0.5);
    });
    const stateAt = (id) => {
      const record = this.recordAt(id, t);
      const st = hass.states[id];
      return st && record ? { ...st, state: record.s, attributes: { ...st.attributes, ...record.a } } : st;
    };
    shown.forEach((b) => {
      labels.fill(b, (cfg) => this.format(cfg, t, column), stateAt);
      b.anchor = (b.x1 + b.x2) / 2;
    });
    labels.measure(shown);
    shown.forEach((b) => {
      b.fits = b.width + 8 <= b.x2 - b.x1;
    });
    return shown;
  }

  /** Rozmístí popisky z historie podle stejných pravidel jako popisky karty, na místo, které má karta teď. */
  arrange(column, shown, opened) {
    const { graph, ctx, plan, size } = this.drawn;
    const { overlap } = this.card;
    const points = shown.filter((b) => b.kind === 'point');
    const spans = shown.filter((b) => b.kind === 'span').sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));
    // popisky se vejdou spíš, když neuhýbají celému grafu, ale jen zvýrazněnému sloupci nebo ničemu
    const ways = [
      [graph.columns, overlap],
      [[column], 'tips'],
      [[], 'full'],
    ].slice(overlap === 'full' ? 1 : 0);
    const flips = [...points, ...spans]
      .filter((b) => b.position === 'auto')
      .map((b) => (b.side && b.side !== b.defaultSide ? 1 : 0));
    const layout = ([columns, over], keep) => {
      const next = { ...ctx, graph: { graph: { ...graph, columns }, overlap: over, sizes: [size], cap: size } };
      const cache = { flips, variant: this.view.variant };
      return {
        ...findLayout(next, points, spans, { cache, key: '', keep, room: plan }),
        ctx: next,
        variant: cache.variant,
      };
    };
    // při přejíždění zůstávají popisky na své straně, dokud se tam vejdou; jinak se hledá znovu
    for (const way of opened ? [] : ways) {
      const result = layout(way, true);
      if (!result.over && !result.cost[0]) return result;
    }
    let best;
    for (const way of ways) {
      const result = layout(way, false);
      if (!best || result.over < best.over) best = result;
      if (!result.over) break;
    }
    return best;
  }

  /** Zvýrazní sloupec (nebo bod spojnice) a na časové ose ukáže na posuvníku, ke kterému okamžiku popisky patří. */
  markColumn(column) {
    const { graph, ctx, plan, size } = this.drawn;
    const { svg, when } = this.view;
    const barTop = plan.above.extent;
    const x = (column.left + column.right) / 2;
    const line = this.card.config.graph.chart_type === 'line';
    const marks = ['above', 'below']
      .filter((side) => column[side])
      .map((side) => {
        const dir = side === 'above' ? -1 : 1;
        const zero = barTop + (dir > 0 ? ctx.barHeight : 0) + dir * GRAPH.ZERO;
        const tip = zero + dir * column[side] * size;
        return line
          ? `<line class="mark" x1="${x}" x2="${x}" y1="${zero}" y2="${tip}"/><circle class="mark" cx="${x}" cy="${tip}" r="5"/>`
          : `<rect class="mark" x="${column.left - 1}" width="${column.right - column.left + 2}" y="${Math.min(zero, tip)}" height="${Math.abs(tip - zero)}" rx="2"/>`;
      });
    const mask = this.card.drawing.underPast ? ' mask="url(#cut-past-under)"' : '';
    svg.insertAdjacentHTML('beforeend', `<g${mask}>${marks.join('')}</g>`);
    // na ose hodnoty je podstatná hodnota, a tu ukazuje popisek
    when.hidden = this.card.graphMode.axis !== 'time';
    if (when.hidden) return;
    when.textContent = formatMoment(middle(column), graph.columns, this.card.hass);
    when.style.top = `${barTop + ctx.barHeight / 2}px`;
    const half = when.offsetWidth / 2;
    when.style.left = `${clamp(x, half, ctx.width - half)}px`;
  }

  /** Současná verze zobrazených popisků zmizí, a s ní i popisky, které by zpod historických jen vykukovaly. */
  coverLive(live, visible) {
    const { drawing } = this.card;
    const replaced = new Set(visible.map((b) => b.live));
    const boxOf = (b) => ({ left: b.node.offsetLeft, width: b.node.offsetWidth, top: b.top, height: b.height });
    const boxes = visible.map(boxOf);
    live.forEach((b) => {
      const box = boxOf(b);
      b.node.classList.toggle('gone', replaced.has(b) || boxes.some((o) => overlaps(o, box)));
    });
    [...drawing.lines.children, ...drawing.halo.children].forEach((l) =>
      l.classList.toggle('gone', replaced.has(l.owner)),
    );
  }

  /** Aktuální hodnota v čase t, null = není známá. */
  currentAt(t) {
    const { entity, attribute } = this.card.sources.current;
    const record = this.recordAt(entity, t);
    const raw = attribute ? record?.a?.[attribute] : record?.s;
    return isNum(raw) ? Number(raw) : null;
  }
}

// náhled karty hlásí editoru, na jakou výšku musel zmenšit graf (null = vešel se); kolik místa zbude, záleží na popiscích
const previews = new EventTarget();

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
const gridRows = ({ height, min_height: min, max_height: max }) => {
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
const heightOf = (c, section) => {
  const own = gridRows(c);
  const set = c.grid_options?.rows;
  const rows = section ? (set ?? own.rows) : undefined;
  if (typeof rows === 'number') {
    const n = clamp(rows, own.min_rows ?? 1, own.max_rows ?? Infinity);
    return { height: rowsToPx(n), limit: rowsToPx(n), rows: n, fromLayout: typeof set === 'number' };
  }
  return { height: Number(c.height) || 0, limit: Number(c.height) || Number(c.max_height) || 0 };
};

const EPS = 0.01;
const textOf = (b) => (b.kind === 'point' ? [b.left, b.right] : [b.textLeft, b.textRight]);

/**
 * Volné místo pro popisek intervalu b, když ostatní popisky zůstanou, kde jsou: [levá, pravá hrana]. from = vzdálenost
 * bližší hrany popisku od posuvníku. Co popisek překrývá už teď, mu nepřekáží.
 */
const roomFor = (ctx, plan, lane, b, mode, from) => {
  const { edgePad, spacing, wallLeft, wallRight } = ctx;
  const { graph, overlap } = ctx.graph;
  const [left, right] = textOf(b);
  let [lo, hi] = mode === 'online' ? [b.x1 + edgePad, b.x2 - edgePad] : [wallLeft, wallRight];
  const avoid = (l, r, gap) => {
    if (r <= left + 1) lo = Math.max(lo, r + gap);
    else if (l >= right - 1) hi = Math.min(hi, l - gap);
  };
  for (const o of lane) {
    if (o !== b) avoid(...textOf(o), mode !== 'online' && o.mode === 'lift' ? spacing : TEXT_GAP);
  }
  // konce sloupců grafu musí zůstat vidět
  for (const c of overlap === 'tips' && graph ? graph.columns : []) {
    const tip = GRAPH.ZERO + c[b.side] * plan.size;
    if (c[b.side] && tip > from - GRAPH.TIP && tip < from + b.height + GRAPH.TIP) avoid(c.left, c.right, 0);
  }
  return [Math.min(lo, left), Math.max(hi, right)];
};

/**
 * Rozšíří zkrácené popisky intervalů v hotovém rozložení, každý zvlášť do volného místa kolem něj. Vrstvy, výška ani ostatní
 * popisky se nemění. Popisek, kterému na čáře nestačí místo, se vysune nad ni, pokud se tam do výšky vrstvy vejde.
 * wishes = [{ b, full, named, bare }]: šířka celého popisku, nejmenší šířka i s názvy a šířka bez názvů.
 * Vrací Map(popisek → true = i s názvy).
 */
const widen = (ctx, plan, wishes) => {
  const widened = new Map();
  // nejdřív popisky, kterým chybí nejméně, ať jich je celých co nejvíc
  for (const wish of [...wishes].sort((x, y) => x.full - x.b.width - (y.full - y.b.width))) {
    const { b } = wish;
    const { lanes, laneSizes, offset } = plan[b.side];
    const n = lanes.findIndex((lane) => lane.includes(b));
    const { lineOffset, height, edge } = laneSizes[n];
    const line = edge + offset - height + lineOffset; // vzdálenost čáry od posuvníku
    const attempt = (mode, low) => {
      const [lo, hi] = roomFor(ctx, plan, lanes[n], b, mode, line + low);
      const named = wish.named <= hi - lo + EPS;
      const target = named ? wish.full : wish.bare;
      const width = Math.min(target, hi - lo);
      // popisek nad čárou musí sahat ke svislicím svého intervalu
      const [min, max] =
        mode === 'online'
          ? [lo, hi - width]
          : [Math.max(lo, b.x2 - ctx.edgePad - width), Math.min(hi - width, b.x1 + ctx.edgePad)];
      return min <= max + EPS && { mode, named, target, width, left: clamp(b.anchor - width / 2, min, max) };
    };
    const lows = { online: -b.height / 2, lift: ctx.lift, far: b.raise };
    let best = attempt(b.mode, lows[b.mode]);
    if (b.mode === 'online' && best.width < wish.bare - EPS && lineOffset + ctx.lift + b.height <= height + EPS) {
      const lifted = attempt('lift', ctx.lift);
      if (lifted && lifted.width > best.width + 1) best = lifted;
    }
    if (!best || best.width <= b.width + EPS) continue;
    const { mode, named, target, width, left } = best;
    Object.assign(b, {
      mode,
      width,
      cutWidth: width < target ? width : 0,
      center: left + width / 2,
      textLeft: left,
      textRight: left + width,
    });
    widened.set(b, named);
  }
  return widened;
};

const ROW_GAP = 4; // mezera mezi částmi řádku
const NAME_LEAST = 36; // užší zkrácený název se raději skryje

/** Popisky karty: jejich obsah, rozměry a výběr rozložení, které se vejde do výšky karty. */
class Labels {
  constructor(card) {
    this.card = card;
  }

  /** Zapomene předchozí rozložení. */
  reset() {
    this.width = 0; // šířka, pro kterou platí poslední rozložení
    this.fitLevel = 0; // stupeň zkrácení popisků, 0 = bez zkrácení
    this.held = null; // poslední rozložení, které platí po dobu posouvání úchytu
    this.cache = {};
    this.spareCache = {}; // totéž pro graf roztažený do volného místa
  }

  /** Vyplní blok popisku (text, ikony) před změřením; text a stav entity mohou být i z historie. */
  fill(b, format = (cfg) => this.card.format.row(cfg), stateOf = (id) => this.card.hass.states[id]) {
    b.node.style.display = '';
    b.node.style.maxWidth = '';
    b.node.classList.remove('wide', 'named');
    b.cutWidth = 0;
    b.rows.forEach((r) => {
      setText(r.value, format(r.cfg));
      if (r.name) {
        const text = asText(
          this.card.templates.value(r.cfg.name) ?? this.card.hass.states[r.cfg.entity]?.attributes.friendly_name,
        );
        setText(r.name, text);
        r.name.hidden = !text;
      }
      if (r.icon && r.cfg.entity) {
        r.icon.hass = this.card.hass;
        r.icon.stateObj = stateOf(r.cfg.entity);
      }
    });
  }

  /** Změří vyplněné bloky; čtou se najednou, aby prohlížeč nepřepočítával stránku po každém z nich. */
  measure(blocks) {
    blocks.forEach((b) => {
      b.width = b.node.offsetWidth;
      b.fullWidth = b.width; // původní šířka (před případným zkrácením)
      b.height = b.node.offsetHeight;
    });
  }

  /** Vybere a změří popisky, které se vůbec zobrazí (skryje prázdné a nulové intervaly). */
  collect(ctx) {
    const v = this.card.values;
    const intervals = this.card.intervals
      .filter((i) => {
        const a = v[i.from];
        const b = v[i.to];
        i.node.style.display = 'none';
        i.mode = null;
        i.dropped = false;
        // interval s nulovou šířkou nedává smysl, zcela se skryje
        if (a === null || b === null || !hasContent(i) || Math.abs(ctx.toX(a) - ctx.toX(b)) < 0.5) return false;
        this.fill(i);
        i.x1 = Math.min(ctx.toX(a), ctx.toX(b));
        i.x2 = Math.max(ctx.toX(a), ctx.toX(b));
        i.anchor = (i.x1 + i.x2) / 2;
        return true;
      })
      .sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));

    const points = this.card.points
      .filter((p) => {
        p.node.style.display = 'none';
        p.mode = null;
        // náhradní konec rozsahu (min nebo max bez známé hodnoty) se jako hodnota bodu neukazuje
        const known =
          p.key === 'min' ? this.card.hasBound.start : p.key === 'max' ? this.card.hasBound.target : v[p.key] !== null;
        const down = this.card.isDown(this.card.sources[p.key]);
        if (!p.show || !(known || down)) return false;
        this.fill(p);
        // nedostupný bod nemá polohu, popisek zůstane na svém konci posuvníku
        const place = { min: v.min, start: v.min, current: v.start ?? v.min, target: v.max, max: v.max }[p.key];
        p.anchor = ctx.toX(down ? place : v[p.key]);
        p.x1 = p.x2 = p.anchor;
        return true;
      })
      .sort((a, b) => a.anchor - b.anchor);

    this.measure([...intervals, ...points]);
    [...intervals, ...points].forEach((b) => placeBlock(ctx, b));
    intervals.forEach((i) => {
      i.fits = i.width + 8 <= i.x2 - i.x1;
    });
    return { intervals, points };
  }

  /** Jedno rozložení při aktuálním stupni zhuštění; drop = kolik nejširších intervalů vynechat, limits = možné výšky grafu. */
  arrange(width, drop, graph, limits, cache = this.cache, keep = false) {
    // výška popisků intervalů se měří u všech (i skrytých), ať vzdálenosti čar nezávisí na tom, co je právě vidět
    const filled = this.card.intervals.filter(hasContent);
    filled.forEach(({ node }) => {
      Object.assign(node.style, { display: '', maxWidth: '' });
      node.classList.remove('wide', 'named');
    });
    const labelHalf = Math.max(10, ...filled.map(({ node }) => node.offsetHeight / 2));
    const ctx = makeCtx(
      width,
      this.card.values,
      this.card.config,
      this.card.handles.bar.offsetHeight || 20,
      labelHalf,
      { graph, overlap: this.card.overlap, ...(graph ? limits : { sizes: [0] }) },
    );
    const collected = this.collect(ctx);
    const measured = collected.points;
    const total = collected.intervals.length;
    const intervals = collected.intervals.slice(0, total - drop);
    collected.intervals.slice(total - drop).forEach((i) => {
      i.dropped = true;
      i.node.style.display = 'none';
    });

    const shape = graph && [
      limits.sizes,
      limits.layers,
      limits.cap,
      ...[graph.left, graph.right].map(Math.round),
      ...graph.columns.flatMap((c) => [c.above, c.below].map((part) => Math.round(part * 50))),
    ];
    const key = [
      width,
      shape,
      ...[...measured, ...intervals].map((b) =>
        [
          b.position,
          b.defaultSide,
          Math.round(b.x1),
          Math.round(b.x2),
          Math.round(b.fullWidth ?? b.width),
          Math.round(b.height),
        ].join(':'),
      ),
    ].join('|');
    const {
      hidden,
      plan,
      cost: [lost],
    } = findLayout(ctx, measured, intervals, { cache, key, keep });
    hidden.forEach((b) => {
      b.node.style.display = 'none';
    });
    return { ctx, plan, total, lost, height: plan.above.extent + ctx.barHeight + plan.below.extent };
  }

  /** Popisky intervalů zkrácené kvůli výšce karty rozšíří v hotovém rozložení tak, jak to dovolí místo kolem každého z nich. */
  widen(ctx, plan) {
    if (!this.fitLevel) return;
    const spans = [plan.above, plan.below].flatMap(({ lanes }) => lanes.flat()).filter((b) => b.kind === 'span');
    spans.forEach(({ node }) => node.classList.add('wide', 'named'));
    const wishes = spans.map((b) => {
      const full = b.node.offsetWidth;
      const rows = b.rows
        .filter((r) => r.name?.offsetWidth)
        .map((r) => ({ name: r.name.offsetWidth + ROW_GAP, row: r.value.parentNode.offsetWidth }));
      const without = (least) => Math.max(0, ...rows.map(({ name, row }) => row - name + Math.min(name, least)));
      const others = b.rows.filter((r) => !r.name?.offsetWidth).map((r) => r.value.parentNode.offsetWidth);
      const caption = b.captionNode?.offsetWidth || 0;
      const bare = rows.length ? Math.max(caption, without(0), ...others) : full;
      // názvy se vrátí, jen když kvůli nim popisek není vyšší
      const named = b.node.offsetHeight > b.height ? Infinity : without(NAME_LEAST + ROW_GAP);
      return { b, full, named, bare };
    });
    const widened = widen(ctx, plan, wishes);
    spans.forEach((b) => {
      b.node.classList.toggle('wide', widened.has(b));
      b.node.classList.toggle('named', !!widened.get(b));
    });
  }

  /** Výška všeho v kartě nad plochou slideru a pod ní (okraje, nadpis, upozornění). */
  chrome() {
    const card = this.card.cardNode.getBoundingClientRect();
    const stage = this.card.stage.getBoundingClientRect();
    const scale = card.width / this.card.cardNode.offsetWidth || 1;
    return (
      (stage.top - card.top) / scale + (parseFloat(getComputedStyle(this.card.stage.parentNode).paddingBottom) || 0)
    );
  }

  /** Najde rozložení popisků a výšku grafu pro současnou šířku a výšku karty a vykreslí je. */
  update() {
    const { card } = this;
    if (!card.values || !card.hass) return;
    const width = card.stage.clientWidth;
    if (!width) return;
    const { height: fixed, limit } = heightOf(card.config, card.place === 'grid');
    const {
      min_height: least,
      graph: { max_height: most, max_layers: layers },
    } = card.config;
    const space = {
      width,
      limit,
      fixed: !!fixed,
      least: Number(least) || 0,
      budget: limit ? limit - this.chrome() : Infinity, // kolik místa zbývá na popisky, posuvník a graf
      graph: card.history.columns(width),
      cap: Number(most) || Infinity, // nejvyšší graf, který dovolí nastavení
      layers: Math.max(0, Math.round(Number(layers) || 0)),
    };
    // úplné hledání zkouší postupně výšky grafu, stupně zkrácení a strany popisků; při posouvání úchytu proto platí poslední
    // výsledek, dokud se popisky vejdou a žádný další se nezkrátí ani neskryje
    const { result, size } = this.keepHeld(space) || this.search(space);
    this.draw(space, result, size);
  }

  /** Rozložení z minulého kroku posouvání úchytu, null = neposouvá se, nebo už nevyhovuje. */
  keepHeld({ width, limit, budget, graph }) {
    const { held } = this;
    if (!this.card.handles.drag || held?.width !== width) return null;
    const result = this.arrange(width, held.drop, graph, held.limits, held.cache, true);
    const fits = result.lost <= held.lost && result.height <= Math.max(limit ? budget : 0, held.height) + 0.5;
    return fits ? { result, size: result.plan.size } : null;
  }

  /** Úplné hledání rozložení. */
  search(space) {
    const { width, graph, cap, layers } = space;
    const auto = cap === Infinity && !layers;
    const fitted = this.fitHeight(space, auto);
    if (this.card.preview) {
      const reduced = graph && !auto && fitted.cap < cap;
      const detail = { config: this.card.rawConfig, size: reduced ? Math.round(fitted.result.plan.size) : null };
      previews.dispatchEvent(new CustomEvent('graph', { detail }));
    }
    const { result, used, size } =
      graph && auto ? this.fillSpare(space, fitted) : { ...fitted, size: fitted.result.plan.size };
    this.held = {
      ...used,
      width,
      drop: fitted.drop,
      lost: result.lost,
      height: result.height,
      limits: { ...used.limits, sizes: [result.plan.size] },
    };
    return { result, size };
  }

  /** Zmenšuje graf a zkracuje a skrývá popisky, dokud se nevejdou do výšky karty. */
  fitHeight({ width, limit, budget, graph, cap: most, layers }, auto) {
    let sizes = [most];
    if (auto) sizes = this.card.overlap === 'tips' ? GRAPH.AUTO : GRAPH.AUTO.slice(0, 1);
    // výška grafu se při posouvání nemění, aby karta neposkakovala
    if (this.card.handles.drag && sizes.includes(this.graphSize)) sizes = [this.graphSize];
    let cap = most;
    // začne se o stupeň níž, než vyšlo minule, ať se nepočítá všechno znovu
    let level = limit && this.width === width ? Math.max(0, this.fitLevel - 1) : 0;
    let drop = 0;
    for (;;) {
      for (let i = 1; i <= 5; i++) this.card.stage.classList.toggle(`fit${i}`, level >= i);
      this.fitLevel = level;
      const allowed = sizes.filter((x) => x <= cap);
      const used = { limits: { sizes: allowed.length ? allowed : [cap], layers, cap }, cache: this.cache };
      const result = this.arrange(width, drop, graph, used.limits);
      const { size } = result.plan;
      const done = { result, used, drop, cap };
      if (result.height <= budget + 0.5) return done;
      // na pevnou výšku se nejdřív zmenší graf, teprve potom se zkracují popisky
      if (graph && size > GRAPH.LOW) cap = Math.max(GRAPH.LOW, size - Math.ceil(result.height - budget));
      else if (level < 5) level++;
      else if (drop < result.total) drop++;
      else return done;
    }
  }

  /** Graf bez omezení výšky vyplní zbytek pevné nebo minimální výšky karty a při plném překryvu i místo mezi popisky. */
  fillSpare({ width, budget, fixed, least, graph }, { result, used, drop }) {
    const found = { result, used, size: result.plan.size };
    const wanted = fixed ? budget : Math.min(budget, least - this.chrome());
    const spare = Math.floor((wanted - result.height) / (graph.above + graph.below));
    // vyšší graf může odsunout i popisky, proto se zkouší postupně menší přírůstky a nakonec původní výška
    for (const part of spare > 0 ? [1, 0.75, 0.5, 0.25, 0] : []) {
      const size = Math.floor(result.plan.size + part * spare);
      found.used = { limits: { sizes: [size] }, cache: this.spareCache };
      found.result = this.arrange(width, drop, graph, found.used.limits, found.used.cache);
      if (found.result.height > wanted + 0.5 && part) continue;
      found.size = size;
      break;
    }
    const { above, below } = found.result.plan;
    if (this.card.overlap === 'full') found.size = Math.max(found.size, Math.min(above.free, below.free));
    return found;
  }

  /** Vykreslí hotové rozložení s grafem vysokým size. */
  draw({ width, graph }, result, size) {
    const { drawing, handles, popup } = this.card;
    this.width = width;
    this.graphSize = size;
    this.widen(result.ctx, result.plan);
    drawing.graph(result.ctx, result.plan, graph, size);
    drawing.labels(result.ctx, result.plan);
    handles.draw(result.ctx, result.plan);
    this.applyHeight();
    if (!popup.view) return;
    popup.drawn = { graph, size, ...result };
    popup.placeHits();
    if (popup.isOpen) popup.show(handles.drag ? null : popup.x, true);
  }

  /** Pevná, minimální nebo maximální výška karty. */
  applyHeight() {
    const { min_height: min, max_height: max } = this.card.config;
    const { height } = heightOf(this.card.config, this.card.place === 'grid');
    const px = (v) => (Number(v) ? `${Number(v)}px` : '');
    Object.assign(this.card.cardNode.style, { height: px(height), maxHeight: height ? '' : px(max) });
    this.card.stage.style.minHeight = !height && Number(min) ? `${Math.max(0, Number(min) - this.chrome())}px` : '';
  }
}

/** Šablony z konfigurace, které průběžně vyhodnocuje Home Assistant. */
class LiveTemplates {
  constructor(card) {
    this.card = card;
    this.used = new Map(); // text šablony → místo v konfiguraci
    this.results = new Map(); // text šablony → { value, entities } nebo { error }
    this.subscriptions = new Map(); // text šablony → odhlášení
  }

  /** Šablony nové konfigurace; výsledky těch, které v ní zůstaly, platí dál. */
  use(templates) {
    this.used = templates;
    this.results = new Map([...this.results].filter(([template]) => templates.has(template)));
  }

  /** Přihlásí k odběru šablony z konfigurace a odhlásí ty, které už nejsou potřeba (i po odebrání karty ze stránky). */
  sync() {
    const wanted = this.card.isConnected && this.card.hass && this.card.config ? [...this.used.keys()] : [];
    this.subscriptions.forEach((off, template) => {
      if (wanted.includes(template)) return;
      this.subscriptions.delete(template);
      off();
    });
    for (const template of wanted.filter((x) => !this.subscriptions.has(x))) {
      let active = true;
      const set = (result) => {
        if (!active) return;
        this.results.set(template, result);
        this.card.queueUpdate();
      };
      const sub = this.card.hass.connection.subscribeMessage(
        (msg) => {
          if (!('error' in msg)) set({ value: msg.result, entities: msg.listeners?.entities });
          else if (msg.level === 'ERROR') set({ error: msg.error });
        },
        {
          type: 'render_template',
          template,
          variables: { user: this.card.hass.user?.name },
          strict: true,
          report_errors: true,
        },
      );
      sub.catch((e) => set({ error: e.message }));
      this.subscriptions.set(template, () => {
        active = false;
        sub
          .then((unsubscribe) => unsubscribe())
          .catch(() => {
            /* odběr nevznikl nebo je spojení zavřené */
          });
      });
    }
  }

  /** Hodnota volby; u šablony její výsledek, prázdný dokud nepřijde nebo když šablona selže. */
  value(v) {
    return isTemplate(v) ? (this.results.get(v)?.value ?? '') : v;
  }
}

const toItem = (v) => (typeof v === 'string' ? { [isTemplate(v) ? 'value' : 'entity']: v } : v);

/** 42 | "sensor.x" | "{{ šablona }}" | {value, entity, attribute, ..., entities} */
const toPoint = (p) => {
  if (p === undefined || p === null || p === '') return {};
  if (isNum(p)) return { value: Number(p) };
  if (typeof p === 'string') return toItem(p);
  return { ...p, ...(p.entities && { entities: p.entities.map(toItem) }) };
};

const normalize = (config) => {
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
const RANGE_FROM = { min: ['start', 'target'], max: ['target', 'start'] };

const rangeOwner = (c, bound) => {
  const [own, other] = RANGE_FROM[bound];
  const on = (k) =>
    flag(c[k].use_entity_range, undefined, false) && (k === 'current' ? !!c[k].entity : controlled(c[k]));
  return on('current') ? 'current' : on(own) ? own : !c[own].entity && on(other) ? other : undefined;
};

const isKnown = (c, k) => !!c[k].entity || !isEmpty(c[k].value) || !!(k in RANGE_FROM && rangeOwner(c, k));

const source = (p) => {
  if (p.entity) return { entity: p.entity, attribute: p.attribute };
  if (isTemplate(p.value)) return { template: p.value };
  return isNum(p.value) ? { number: Number(p.value) } : null;
};

/** Všechny šablony v konfiguraci: text šablony → místo prvního použití. */
const templatesIn = (c) => {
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

const STYLES = `
hui-view-container,
ha-card {
  display: block;
}
ha-card {
  box-sizing: border-box;
  overflow: hidden;
}
/* bez pozadí: obsah lícuje s okolím, místo kolem něj nechává to, v čem karta je */
.no-background {
  --rsc-surface: transparent;
  background: none;
  backdrop-filter: none;
  box-shadow: none;
  border: none;
  border-radius: 0;
}
.no-background > .card-header {
  padding-top: 0;
  padding-inline: 0;
}
.no-background > .card-content {
  padding: 0;
}
/* pevná výška: nejdřív se zkracují a mizí názvy a popisky, potom hodnoty a nakonec další řádky;
   wide = popisek intervalu rozšířený do volného místa, named = i s názvy */
.stage.fit1 .block:not(.wide) .name,
.stage.fit1 .block:not(.wide) .caption {
  max-width: 80px;
}
.stage.fit2 .block:not(.wide) .name,
.stage.fit2 .block:not(.wide) .caption {
  max-width: 36px;
}
.stage.fit3 .block:not(.named) .name,
.stage.fit3 .caption:not(:only-child) {
  display: none;
}
.stage.fit4 .block:not(.wide) .value {
  max-width: 52px;
}
.stage.fit5 .row ~ .row {
  display: none;
}
.stage {
  position: relative;
  width: 100%;
}
svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: visible;
}
line {
  stroke: var(--rsc-line);
  stroke-width: 1;
}
.from {
  stop-color: var(--rsc-graph-from);
  stop-opacity: var(--rsc-graph-from-opacity);
}
.to {
  stop-color: var(--rsc-graph-to);
}
.area {
  opacity: 0.4;
}
/* obrys čar v barvě pozadí; všechny obrysy leží pod všemi čarami, takže nepřekryjí ani čáru těsně vedle */
.halo {
  fill: none;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.halo line,
.halo path {
  stroke: ${CARD_BACKGROUND};
}
/* bez pozadí se obrysy a místo pod popisky z grafu vyříznou maskou */
mask .halo > * {
  stroke: #000;
}
.under rect {
  opacity: var(--rsc-label-opacity);
}
.halo line {
  stroke-width: 3;
}
.halo path {
  stroke-width: 4;
}
.curve {
  fill: none;
  stroke: var(--rsc-graph-to);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.bar {
  position: absolute;
  left: ${INSET}px;
  right: ${INSET}px;
  height: var(--rsc-box);
  touch-action: pan-y;
}
.track {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: var(--rsc-track);
  transform: translateY(-50%);
  border-radius: var(--rsc-radius);
  overflow: hidden;
}
.track::before {
  content: "";
  position: absolute;
  inset: 0;
  background: var(--rsc-bg);
  opacity: var(--rsc-bg-opacity);
}
.seg {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: var(--rsc-seg-radius);
}
.seg.cur {
  background: var(--rsc-current);
}
.seg.tgt {
  background: color-mix(
    in srgb,
    var(--rsc-target) calc(var(--control-slider-background-opacity, 0.2) * 100%),
    ${CARD_BACKGROUND}
  );
}
.block {
  position: absolute;
  z-index: 1;
  width: max-content;
  max-width: 100%;
  box-sizing: border-box;
  text-align: center;
  line-height: 1.3;
  display: flex;
  flex-direction: column;
  align-items: center;
  font-size: var(--rsc-font, var(--ha-font-size-m, 14px));
  --rsc-bg-text: ${CARD_BACKGROUND};
  text-shadow:
    1px 0 var(--rsc-bg-text),
    -1px 0 var(--rsc-bg-text),
    0 1px var(--rsc-bg-text),
    0 -1px var(--rsc-bg-text);
}
/* každý řádek má vlastní pozadí, vedle kratších řádků tak zůstane graf vidět */
.caption,
.row {
  background: color-mix(in srgb, var(--rsc-bg-text) var(--rsc-label-opacity), transparent);
  border-radius: var(--ha-border-radius-sm, 4px);
}
.caption {
  font-size: 0.85em;
  color: var(--secondary-text-color);
  padding: 0 3px;
  box-sizing: border-box;
}
.row {
  display: flex;
  gap: 4px;
  align-items: center;
  justify-content: center;
  width: max-content;
  max-width: 100%;
  min-width: 0;
  min-height: 20px;
  box-sizing: border-box;
  border: 0;
  padding: 0 4px;
  font: inherit;
  font-size: inherit;
  color: var(--primary-text-color);
  white-space: nowrap;
  text-shadow: inherit;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
button.row {
  cursor: pointer;
}
button.row:hover {
  background: var(--secondary-background-color);
}
.row:focus-visible,
.thumb:focus-visible {
  outline: 2px solid var(--primary-color);
}
.icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  overflow: hidden;
  line-height: 0;
  --mdc-icon-size: 16px;
  color: var(--secondary-text-color);
}
state-badge.icon {
  line-height: 16px;
  border-radius: 50%;
  color: var(--state-icon-color, #44739e);
}
.icon > * {
  display: flex;
  flex: none;
  width: 16px;
  height: 16px;
  --mdc-icon-size: 16px;
}
.name,
.value {
  min-width: 0;
  padding: 4px 0;
  margin: -4px 0;
  white-space: nowrap;
}
.name {
  color: var(--secondary-text-color);
  font-size: 0.85em;
  flex: 0 10 auto;
  overflow: hidden;
  text-overflow: ellipsis;
}
.value {
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wide .name {
  flex-shrink: 1000;
}
.caption {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* střed textu (ne řádku) na jedné lince s ikonou, kde to prohlížeč umí */
@supports (text-box: trim-both cap alphabetic) {
  .name,
  .value {
    text-box: trim-both cap alphabetic;
  }
}
.thumb:disabled {
  pointer-events: none;
  cursor: default;
}
/* hodnoty z historie: leží nad kartou a jen se zobrazují, klepnutí patří popiskům a úchytům pod nimi */
.hit {
  position: absolute;
  touch-action: pan-y pinch-zoom;
}
.past {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: none;
  pointer-events: none;
  --rsc-label-opacity: 100%;
}
.stage.history .past {
  display: block;
}
.stage.history > :not(.past) {
  opacity: var(--rsc-history-opacity);
}
.stage.history .gone {
  opacity: 0;
}
.past line {
  stroke: color-mix(in srgb, var(--rsc-current) 55%, ${CARD_BACKGROUND});
}
.past .mark {
  fill: var(--rsc-graph-to);
  stroke: none;
}
.past line.mark {
  stroke: var(--rsc-graph-to);
  stroke-width: 2;
}
.past circle.mark {
  stroke: ${CARD_BACKGROUND};
  stroke-width: 2;
}
.when {
  position: absolute;
  transform: translate(-50%, -50%);
  padding: 0 6px;
  border-radius: var(--ha-border-radius-pill, 9999px);
  white-space: nowrap;
  font-size: var(--ha-font-size-s, 12px);
  line-height: 1.5;
  background: var(--primary-text-color);
  color: var(--ha-card-background, var(--card-background-color, #fff));
}
ha-card.outgrown {
  overflow: visible;
  z-index: 2;
}
@media (prefers-reduced-motion: no-preference) {
  .stage > * {
    transition: opacity 0.12s;
  }
}
.alerts {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.alerts:not(:empty) {
  margin-bottom: 8px;
}
.thumb {
  position: absolute;
  z-index: 2;
  width: 44px;
  margin-left: -22px;
  border: 0;
  background: none;
  padding: 0;
  cursor: ew-resize;
  touch-action: pan-y;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.thumb::after {
  content: "";
  flex: none;
}
.wide .thumb::after {
  width: 4px;
  height: calc(var(--rsc-box) * 0.5);
  border-radius: 2px;
  background: #fff;
}
.wide .thumb.target::after {
  box-shadow: 0 0 0 1px var(--rsc-target);
}
.thin .thumb.start::after {
  background: var(--rsc-start);
}
.thin .thumb::after {
  width: var(--rsc-hsize);
  height: var(--rsc-hsize);
  border-radius: 50%;
  background: var(--rsc-thumb);
}
`;

/** Karta: konfigurace, stavy z Home Assistantu a hodnoty bodů. Ostatní práci dělají její části. */
class IntervalSliderCard extends HTMLElement {
  constructor() {
    super();
    this.templates = new LiveTemplates(this);
    this.history = new GraphHistory(this);
    this.format = new Formatter(this);
    this.alerts = new Alerts(this);
    this.handles = new Handles(this);
    this.drawing = new Drawing(this);
    this.labels = new Labels(this);
    this.popup = new HistoryPopup(this);
  }

  static getStubConfig() {
    return {
      min: { value: 0 },
      start: { value: 20 },
      current: { value: 45 },
      target: { value: 80 },
      max: { value: 100 },
    };
  }

  static getConfigElement() {
    return document.createElement('interval-slider-card-editor');
  }

  setConfig(config) {
    this.rawConfig = JSON.stringify(config);
    const { config: fixed, notes, unknown } = sanitize(config);
    const c = normalize(fixed);
    this.fixes = notes;
    this.unknown = unknown;
    // interval bez platných krajních bodů se přeskočí
    c.intervals = (c.intervals || []).filter((i) => KEYS.includes(i.from) && KEYS.includes(i.to));
    this.config = c;
    this.sources = Object.fromEntries(KEYS.map((k) => [k, source(c[k])]));
    for (const bound of Object.keys(RANGE_FROM)) {
      const owner = rangeOwner(c, bound);
      if (!owner) continue;
      this.sources[bound] = { entity: c[owner].entity, bound };
      c[bound] = { ...c[bound], entity: undefined, value: undefined };
    }
    this.handles.reset();
    this.templates.use(templatesIn(c));
    // u climate/fan/cover je hodnota v atributu, ne ve stavu
    for (const k of ['start', 'target']) {
      const attribute = this.handles.info(k)?.attribute;
      const t = this.sources[k];
      if (attribute && t?.entity && !t.attribute) this.sources[k] = { ...t, attribute, implied: true };
    }
    this.overlap = ENUMS.overlap.includes(c.graph.overlap) ? c.graph.overlap : GRAPH_DEFAULTS.overlap;
    this.graphMode = Object.fromEntries(
      ['axis', 'time_range', 'width'].map((k) => [k, ENUMS[k].includes(c.graph[k]) ? c.graph[k] : GRAPH_DEFAULTS[k]]),
    );
    this.build();
    if (this._hass) this.update();
  }

  get hass() {
    return this._hass;
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this.config) return;
    if (!old) {
      this.templates.sync();
      this.history.sync();
    }
    if (
      !old ||
      ['themes', 'locale', 'formatEntityState', 'formatEntityAttributeValue'].some((k) => old[k] !== hass[k]) ||
      [...this.entityIds].some((id) => old.states[id] !== hass.states[id])
    ) {
      this.update();
    }
  }

  /** Výsledky šablon chodí po jednom, karta se překreslí jednou za snímek. */
  queueUpdate() {
    if (this.queued) return;
    this.queued = requestAnimationFrame(() => {
      this.queued = null;
      this.update();
    });
  }

  /** Texty v jazyce nastaveném v HA. */
  get texts() {
    return stringsFor(this._hass.locale?.language);
  }

  connectedCallback() {
    this.templates.sync();
    this.history.sync();
    // graf podle času se posouvá, i když se žádná hodnota nemění
    clearInterval(this.ticker);
    if (this.config?.graph.intensity && this.graphMode.axis === 'time')
      this.ticker = setInterval(() => this.queueUpdate(), 60000);
    this.resizeObserver =
      this.resizeObserver ||
      new ResizeObserver(() => {
        // jen změna šířky, jinak by změna výšky vyvolávala smyčku
        if (this.stage && this.stage.clientWidth !== this.labels.width) this.labels.update();
      });
    if (this.stage) this.resizeObserver.observe(this.stage);
  }

  disconnectedCallback() {
    this.templates.sync();
    this.history.sync();
    clearInterval(this.ticker);
    cancelAnimationFrame(this.queued);
    this.queued = null;
    this.resizeObserver?.disconnect();
    this.popup.hide();
    this.handles.release();
  }

  // Masonry rozkládá karty podle této výšky (1 = 50 px)
  getCardSize() {
    return Math.max(1, Math.ceil((this.offsetHeight || 200) / 50));
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, ...gridRows(this.config || {}) };
  }

  // „grid“ = karta je v sekci
  get layout() {
    return this.place;
  }

  set layout(place) {
    this.place = place;
    this.labels.update();
  }

  /** Vytvoří prvky karty podle konfigurace; hodnoty a polohy doplní update(). */
  build() {
    this.popup.hide();
    this.popup.reset();
    const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLES}</style>`;
    const { theme, title, graph } = this.config;
    // motiv jen pro tuto kartu nastaví prvek HA, který ho nastavuje i pohledům: včetně odvozených barev a tmavého základu
    const host = theme ? el('hui-view-container', '', root) : root;
    host.theme = theme;
    this.cardNode = el('ha-card', '', host);
    this.handles.thinHeight = applyShape(this.cardNode, this.config);
    // nadpis a odsazení obsahu styluje ha-card
    const bare = flag(this.config.no_background, undefined, false);
    this.cardNode.classList.toggle('no-background', bare);
    if (title) el('h1', 'card-header', this.cardNode).textContent = title;
    const content = el('div', 'card-content', this.cardNode);

    const shield = this.bindCardActions();
    this.alerts.box = shield(el('div', 'alerts', content));
    this.alerts.shown = '';

    this.resizeObserver?.disconnect();
    this.stage = el('div', `stage ${this.handles.thinHeight ? 'thin' : 'wide'}`, content);
    this.labels.reset();
    this.drawing.build(this.stage, bare);
    const past = !!graph.intensity && flag(graph.history_popup, undefined, false);
    this.popup.hits = past ? { above: el('div', 'hit', this.stage), below: el('div', 'hit', this.stage) } : {};
    this.handles.build(this.stage, shield);

    // entity, po jejichž změně se karta překreslí; další přidají řádky popisků
    this.entityIds = new Set(
      [...Object.values(this.sources).map((s) => s?.entity), graph.intensity, graph.start_time, graph.end_time].filter(
        Boolean,
      ),
    );
    const { pointBlock, spanBlock } = blockBuilders(this, shield);
    this.points = KEYS.filter((k) => this.sources[k]).map((key) => pointBlock(key));
    this.intervals = this.config.intervals.map((i) => spanBlock(i));
    this.popup.view = null;
    if (past) this.popup.build(this.config.intervals, pointBlock, spanBlock);
    if (this.isConnected) this.connectedCallback();
  }

  /** Akce karty; platí mimo popisky, upozornění a posuvník, kterým jde hýbat. Vrací funkci, která prvek od nich oddělí. */
  bindCardActions() {
    const used = ACTIONS.some((a) => hasAction(this.config[a]));
    // klepnutí prstem do grafu ukáže hodnoty z historie místo akce karty a klepnutí mimo ně je jen skryje
    if (used) this.bindActions(this.cardNode, this.config, (action) => action === 'tap' && this.popup.graphTapped);
    this.cardNode.addEventListener(
      'pointerdown',
      (e) => {
        this.popup.graphTapped = e.pointerType === 'touch' && this.popup.isOpen && !e.target.closest('button,.bar');
      },
      true,
    );
    this.cardNode.addEventListener(
      'keydown',
      () => {
        this.popup.graphTapped = false;
      },
      true,
    );
    return (node, active = () => true) => {
      const stop = (e) => {
        if (active()) e.stopPropagation();
      };
      if (used)
        ['touchstart', 'touchend', 'touchcancel', 'mousedown', 'click', 'keydown'].forEach((name) =>
          node.addEventListener(name, stop),
        );
      return node;
    };
  }

  /** Číselná hodnota zdroje bodu, null = není známá. */
  read(src) {
    if (!src) return null;
    if (src.number !== undefined) return src.number;
    const st = this._hass.states[src.entity];
    if (src.bound) return st ? entityRange(src.entity, st.attributes)[src.bound] : null;
    let raw = src.attribute ? st?.attributes[src.attribute] : st?.state;
    if (src.template) raw = this.templates.value(src.template);
    return isNum(raw) ? Number(raw) : null;
  }

  /** Entita bodu je nedostupná nebo zrovna nemá hodnotu, kterou úchyt ovládá (vypnuté topení). */
  isDown(src) {
    if (!src?.entity || src.bound) return false;
    const st = this._hass.states[src.entity];
    return isDown(st) || (!!st && !!src.implied && this.read(src) === null);
  }

  /** Načte hodnoty bodů a překreslí celou kartu. */
  update() {
    this.history.sync(); // začátek průběhu se mohl posunout před načtenou historii
    const v = Object.fromEntries(KEYS.map((k) => [k, this.read(this.sources[k])]));
    this.hasBound = { start: v.min !== null, target: v.max !== null };
    // rozsah slideru: chybějící min převezme start, chybějící max převezme cíl (v obráceném pořadí naopak); aktuální
    // hodnota za nimi rozsah rozšíří, jinak by na slideru neležela na svém místě
    const [low, high] = ordered(v);
    v.min = v.min ?? (low === null ? 0 : Math.min(low, v.current ?? low));
    v.max = v.max ?? (high === null ? 100 : Math.max(high, v.current ?? high));
    for (const k of ['start', 'target']) {
      if (this.handles.pending[k] !== null && v[k] === this.handles.pending[k]) this.handles.pending[k] = null;
      const live = this.handles.drag?.key === k ? this.handles.drag.value : this.handles.pending[k];
      if (live !== null) v[k] = live;
    }
    this.values = v;
    this.handles.controls = { start: this.handles.control('start', v), target: this.handles.control('target', v) };
    this.alerts.show();
    paint(this);
    this.labels.update();
  }

  /** Akce prvku podle konfigurace cfg; skip rozhodne, že se akce nemá provést. */
  bindActions(target, cfg, skip) {
    const config = { entity: cfg.entity, ...Object.fromEntries(ACTIONS.map((a) => [a, cfg[a] || { action: 'none' }])) };
    bindHaActions(target, { hasHold: hasAction(cfg.hold_action), hasDoubleClick: hasAction(cfg.double_tap_action) });
    // akci (more-info, navigate, url, toggle, perform-action...) provede samo HA
    target.addEventListener('action', (e) => {
      e.stopPropagation();
      if (skip?.(e.detail.action)) return;
      this.dispatchEvent(
        new CustomEvent('hass-action', { bubbles: true, composed: true, detail: { action: e.detail.action, config } }),
      );
    });
  }
}

/** Výška karty má v editoru jedno pole a druh, v konfiguraci má každý druh vlastní volbu. */
const HEIGHT_KEYS = { fixed: 'height', max: 'max_height', min: 'min_height' };

const heightMode = (c) => Object.keys(HEIGHT_KEYS).find((mode) => c[HEIGHT_KEYS[mode]]);

/** Nápověda pod výškou; section = karta je v sekci. */
const heightHelp = (c, mode, t, section) => {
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
const ACTIONS_TYPE = 'interval_slider_actions';

const actionsSchema = ([tap, ...rest], remove) => [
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
const INTERVAL_CONTEXT = { from: { other: 'to' }, to: { other: 'from' }, entities: { from: 'from', to: 'to' } };

const ATTRIBUTE_CONTEXT = { filter_entity: 'entity' };
const hasAttributes = (st) => Object.keys(st?.attributes || {}).some((name) => !META_ATTRIBUTES.includes(name));
const BOOL = { boolean: {} };
const TEXT = { text: {} };
const PERCENT = { number: { mode: 'slider', min: 0, max: 100, step: 5, unit_of_measurement: '%' } };
const MULTILINE = { text: { multiline: true } };
const TEMPLATE_SELECTOR = 'interval_slider_template';
const PAST_TEMPLATE = { [TEMPLATE_SELECTOR]: {} };

// volba, která při ostatním nastavení nemá žádný účinek, je v editoru skrytá; ve schématu zůstává, ať ha-form
// nepřestavuje pole za ní
const only = (active, field) => (active ? field : { ...field, visible: false });

// rozbalovací blok jako u bodů; flatten = hodnoty zůstávají na stejné úrovni konfigurace; blok bez viditelných voleb se skryje
const group = (name, title, schema) =>
  only(
    schema.some((f) => f.visible !== false),
    { type: 'expandable', name, title, flatten: true, schema },
  );

// pole vedle sebe, v úzkém editoru pod sebou
const row = (name, schema) => ({ type: 'grid', name, flatten: true, column_min_width: '160px', schema });

const makeSchema = (config, t, states, { graphSize, heightLocked }) => {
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
const LIST_SELECTOR = 'interval_slider_list';

/** Výběr hranice intervalu; hodnotu druhé hranice dostane v context a nenabízí ji. */
const POINT_SELECTOR = 'interval_slider_point';

/** Upozornění mezi poli formuláře. */
const NOTICE_SELECTOR = 'interval_slider_notice';

const thicknessOk = (t) => (t >= 2 && t <= 8) || (t >= 20 && t <= 80);
const cleanEntry = (e) => compact(e, ENTRY_DEFAULTS);

// pevné pořadí intervalů v editoru: podle začátku, pak podle konce
const sortIntervals = (list) =>
  [...list].sort((a, b) => KEYS.indexOf(a.from) - KEYS.indexOf(b.from) || KEYS.indexOf(a.to) - KEYS.indexOf(b.to));

/** Vizuální editor karty; pole kreslí formulář HA (ha-form) podle schématu. */
class IntervalSliderCardEditor extends HTMLElement {
  constructor() {
    super();
    this._onGraph = ({ detail: { config, size } }) => {
      if (config !== JSON.stringify(this._config) || size === (this._graphSize ?? null)) return;
      this._graphSize = size;
      this._render();
    };
  }

  connectedCallback() {
    previews.addEventListener('graph', this._onGraph);
  }

  disconnectedCallback() {
    previews.removeEventListener('graph', this._onGraph);
  }

  setConfig(config) {
    const { config: fixed, notes } = sanitize(config);
    this._config = fixed;
    this._fixes = notes;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  get _t() {
    return stringsFor(this._hass.locale?.language);
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) this._create();
    this._form.hass = this._hass;
    const config = normalize(this._config);
    // řádky z Rozvržení přebíjejí pevnou výšku, pole ji proto jen ukazuje; minimum a maximum zůstávají jako meze řádků
    const { fromLayout, height } = heightOf(config, this._section);
    const locked = !!fromLayout && ['fixed', undefined].includes(heightMode(config));
    this._heightMode = locked ? 'fixed' : heightMode(config) || this._heightMode || 'min';
    this._heightLocked = locked;
    // schéma se předá, jen když se změnilo (jazyk, vzorky barev, skryté volby), jinak se formulář nepřekresluje celý
    const schema = makeSchema(config, this._t, this._hass.states, {
      graphSize: this._graphSize ?? null,
      heightLocked: locked,
    });
    const key = JSON.stringify(schema);
    if (this._schemaKey !== key) {
      this._schemaKey = key;
      this._form.schema = schema;
    }
    this._form.data = {
      ...CARD_DEFAULTS,
      ...this._formData(config),
      height_mode: this._heightMode,
      height_value: locked ? height : config[HEIGHT_KEYS[this._heightMode]],
    };
    if (this._fixes.length) this._offerFixes();
  }

  /** Vytvoří formulář a upozornění nad ním. */
  _create() {
    this._warn = el('ha-alert', '', this);
    this._warn.alertType = 'warning';
    this._warn.hidden = true;
    this._warn.style.marginBottom = 'var(--ha-space-3, 12px)';
    this._form = el('ha-form', '', this);
    // okno intervalu: vazby mezi poli seznam HA nepředává
    this._form.addEventListener('show-dialog', ({ detail: { dialogParams: params } }) => {
      if (!params?.schema?.some((f) => f.name === 'from')) return;
      params.schema = params.schema.map((f) => ({ ...f, context: INTERVAL_CONTEXT[f.name] }));
    });
    this._form.addEventListener('focusout', () => this._checkThickness());
    // seznam intervalů pojmenovává nadpis jeho sekce
    this._form.computeLabel = (s) =>
      s.name === 'intervals' ? '' : s.label || this._t.labels[s.name] || s.title || s.name;
    this._form.computeHelper = (s) => {
      if (s.name === 'height_value') return heightHelp(this._config, this._heightMode, this._t, this._section);
      if (s.help || s.disabled) return s.help;
      if (s.name === 'value') return this._t.value_help.point;
      return this._t.helpers[s.name];
    };
    this._form.addEventListener('value-changed', (e) => {
      e.stopPropagation();
      this._warn.hidden = true;
      const config = this._fromForm(e.detail.value);
      // formulář se překreslí hned, nečeká, až HA vrátí uloženou konfiguraci
      this._config = config;
      this._render();
      this._save(config);
    });
  }

  /** Hodnoty formuláře převede na konfiguraci; výchozí hodnoty se do ní nezapisují. */
  _fromForm(value) {
    const config = { ...value };
    this._syncRange(config);
    this._syncHeight(config);
    this._thicknessEdited = config.bar_height !== this._config.bar_height || this._thicknessEdited;
    config.graph = compact(config.graph || {}, GRAPH_DEFAULTS);
    if (!Object.keys(config.graph).length) delete config.graph;
    KEYS.forEach((k) => {
      const point = { ...config[k] };
      if (point.entities) point.entities = point.entities.map(cleanEntry);
      // číslo z textového pole; rozepsané „1.“ zůstane textem, dokud není celé
      if (String(Number(point.value)) === point.value) point.value = Number(point.value);
      config[k] = compact(point, POINT_DEFAULTS);
      if (!Object.keys(config[k]).length) delete config[k];
    });
    if (config.intervals) {
      config.intervals = sortIntervals(config.intervals).map((i) =>
        compact(
          { ...i, layer: layerOf(i.layer) || i.layer, entities: (i.entities || []).map(cleanEntry) },
          INTERVAL_DEFAULTS,
        ),
      );
    }
    return compact(config, CARD_DEFAULTS);
  }

  /** Konfigurace pro formulář; ukazuje i výchozí hodnoty, aby bylo vidět, co je zvolené. */
  _formData(config) {
    // barva zapsaná v YAML jako pole [r, g, b] se ukáže jako text
    const colorsShown = (o) =>
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, EDITOR_COLORS.includes(k) ? colorText(v) : v]));
    const shown = (o) =>
      Object.fromEntries(
        Object.entries(colorsShown(o)).map(([k, v]) => [
          k,
          k in ENTRY_DEFAULTS && typeof v === 'boolean' ? (v ? 'yes' : 'no') : v,
        ]),
      );
    const entries = (list) => list.map((e) => ({ ...ENTRY_DEFAULTS, ...shown(e) }));
    const data = colorsShown(config);
    data.graph = { ...GRAPH_DEFAULTS, ...colorsShown(data.graph) };
    KEYS.forEach((k) => {
      data[k] = { ...POINT_DEFAULTS, ...shown(data[k]), value: asText(data[k].value) };
      if (data[k].entities) data[k].entities = entries(data[k].entities);
      const owner = k in RANGE_FROM && rangeOwner(config, k);
      if (owner) Object.assign(data[k], { entity: undefined, value: asText(this._bound(config[owner].entity, k)) });
    });
    if (data.intervals) {
      data.intervals = sortIntervals(data.intervals).map((i) => ({
        ...INTERVAL_DEFAULTS,
        ...shown(i),
        layer: String(i.layer ?? 'auto'),
        entities: entries(i.entities),
      }));
    }
    return data;
  }

  /** Překlepy se jen ohlásí, do konfigurace se opravy dostanou až s pokynem uživatele. */
  _offerFixes() {
    this._alert(this._t.editor_fixed(describe(this._t, this._fixes)));
    const button = el('ha-button', '', this._warn);
    button.slot = 'action';
    button.appearance = 'plain';
    button.textContent = this._t.fix;
    button.addEventListener('click', () => {
      this._warn.hidden = true;
      this._save(this._config);
    });
    this._fixes = [];
  }

  _alert(text) {
    this._warn.textContent = text;
    this._warn.hidden = false;
  }

  /** Pole a druh výšky převede na volbu konfigurace; dokud je uživatel nezmění, zůstane konfigurace, jak je. */
  _syncHeight(config) {
    const { height_value: value, height_mode: mode } = config;
    delete config.height_value;
    delete config.height_mode;
    if (this._heightLocked) return;
    if (value === this._config[HEIGHT_KEYS[this._heightMode]] && mode === this._heightMode) return;
    Object.values(HEIGHT_KEYS).forEach((key) => delete config[key]);
    this._heightMode = mode || 'min';
    config[HEIGHT_KEYS[this._heightMode]] = value || undefined;
  }

  /** Konec rozsahu (min nebo max) z entity, null = není známý. */
  _bound(entity, bound) {
    return entityRange(entity, this._hass.states[entity]?.attributes)[bound];
  }

  /**
   * Konce rozsahu převzaté z entity: formulář je ukazuje jako hodnotu, do konfigurace ale nepatří, zůstává tam nastavená
   * hodnota. Po vypnutí se převzaté číslo ponechá jako výchozí, když žádné nastavené není. U nově vybrané entity, ke které
   * chybí konec rozsahu, se převzetí zapne samo.
   */
  _syncRange(config) {
    const old = normalize(this._config);
    for (const bound of Object.keys(RANGE_FROM)) {
      const owner = rangeOwner(old, bound);
      if (!owner) continue;
      const { entity, value } = old[bound];
      const next = normalize(config);
      const kept = entity || !isEmpty(value) || rangeOwner(next, bound) || next[owner].entity !== old[owner].entity;
      config[bound] = { ...config[bound], entity, value: kept ? value : this._bound(old[owner].entity, bound) };
    }
    for (const [k, bound] of Object.entries(HANDLE_BOUND)) {
      const next = normalize(config);
      if (next[k].entity !== old[k].entity && controlled(next[k]) && !isKnown(next, bound))
        config[k] = { ...config[k], use_entity_range: true };
    }
  }

  /** Karta je v sekci dashboardu; HA to dává vědět prvku, ve kterém je editor. Bez něj rozhodne nastavení řádků. */
  get _section() {
    for (let node = this; node; node = node.parentNode || node.host) {
      if ('sectionConfig' in node) return !!node.sectionConfig;
    }
    return !!this._config.grid_options;
  }

  _save(config) {
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
  }

  /** Tloušťka mimo povolený rozsah se po opuštění pole smaže s upozorněním. */
  _checkThickness() {
    const raw = this._config?.bar_height;
    if (!this._thicknessEdited) return;
    this._thicknessEdited = false;
    if (isEmpty(raw) || thicknessOk(Number(raw))) return;
    const config = { ...this._config };
    delete config.bar_height;
    this._config = config;
    this._alert(this._t.thickness_removed(raw));
    this._save(config);
    this._render();
  }
}

/** Vlastnosti, po jejichž změně se prvek překreslí. */
const rendered = (cls, names) =>
  names.forEach((name) =>
    Object.defineProperty(cls.prototype, name, {
      get() {
        return this[`_${name}`];
      },
      set(value) {
        this[`_${name}`] = value;
        this._render();
      },
    }),
  );

/**
 * Vlastní selektory: okno položky seznamu dostává pevné schéma, závislosti mezi poli proto umí jen vlastní prvek.
 * ha-selector vykreslí ha-selector-<typ>, ten uvnitř použije standardní selektor HA.
 */
class WrappedSelector extends HTMLElement {
  _render() {
    if (!this._selector) return;
    this._inner = this._inner || el('ha-selector', '', this);
    Object.assign(this._inner, {
      hass: this._hass,
      label: this._label,
      required: this._required,
      disabled: this._disabled,
      helper: this._helper,
      ...this._wrap(),
    });
  }
}

rendered(WrappedSelector, ['hass', 'selector', 'value', 'label', 'helper', 'required', 'disabled', 'context']);

/**
 * Nepovinné akce: tlačítko s nabídkou zbývajících akcí je z HA (ha-form-optional_actions), to ale přidané pole neumí odebrat.
 * Každá přidaná akce má proto vlastní řádek se standardním polem a košem. ha-form vykreslí ha-form-<typ>.
 */
const ICON_REMOVE = 'M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z';

/** První prvek daného typu uvnitř prvku HA, i ve vnořených shadow DOM. */
const findInside = (root, tag) => {
  for (const node of root?.querySelectorAll('*') || []) {
    const found = node.localName === tag ? node : findInside(node.shadowRoot, tag);
    if (found) return found;
  }
  return null;
};

class OptionalActions extends HTMLElement {
  _render() {
    if (!this._schema) return;
    if (!this._rows) this._create();
    const { schema: fields, remove } = this._schema;
    const update = (form, schema, data) =>
      Object.assign(form, {
        hass: this._hass,
        schema,
        data,
        disabled: this._disabled,
        computeLabel: this._computeLabel,
        computeHelper: this._computeHelper,
      });
    for (const field of fields) {
      const { name } = field;
      const row = (this._rows[name] = this._rows[name] || this._row(name));
      if (!isEmpty(this._data?.[name])) this._open.add(name);
      const open = this._open.has(name);
      row.node.style.display = open ? 'flex' : 'none';
      row.remove.label = `${remove}: ${this._computeLabel?.(field, this._data) || name}`;
      update(row.form, open ? [field] : [], this._data);
    }
    const rest = fields.filter(({ name }) => !this._open.has(name));
    update(this._add, rest.length ? [{ name: '', type: 'optional_actions', flatten: true, schema: rest }] : [], {});
  }

  _create() {
    this._rows = {};
    this._open = new Set();
    this._add = el('ha-form', '', this);
    // výběr z nabídky otevře vlastní řádek místo pole v prvku HA
    this._add.addEventListener(
      'wa-select',
      (e) => {
        e.stopPropagation();
        this._open.add(e.detail.item.value);
        this._render();
      },
      true,
    );
  }

  _row(name) {
    const node = el('div', '', this);
    node.style.cssText = 'gap:var(--ha-space-2,8px);margin-bottom:var(--ha-space-6,24px)';
    this.insertBefore(node, this._add);
    const form = el('ha-form', '', node);
    form.style.flex = '1';
    const remove = el('ha-icon-button', '', node);
    remove.path = ICON_REMOVE;
    remove.style.alignSelf = 'flex-start';
    // koš je na středu výběru akce: popisek je podle verze HA v něm nebo nad ním, další pole akce jsou pod ním
    new ResizeObserver(() => {
      const select = findInside(form.shadowRoot, 'ha-select')?.getBoundingClientRect();
      if (!select?.height) return;
      const top = select.top - node.getBoundingClientRect().top;
      remove.style.marginTop = `${top + (select.height - remove.offsetHeight) / 2}px`;
    }).observe(form);
    const change = (value) =>
      this.dispatchEvent(
        new CustomEvent('value-changed', { detail: { value: { [name]: value } }, bubbles: true, composed: true }),
      );
    form.addEventListener('value-changed', (e) => {
      e.stopPropagation();
      change(e.detail.value[name]);
    });
    remove.addEventListener('click', () => {
      this._open.delete(name);
      this._data = { ...this._data, [name]: undefined };
      this._render();
      change(undefined);
    });
    return { node, form, remove };
  }
}

rendered(OptionalActions, ['hass', 'schema', 'data', 'disabled', 'computeLabel', 'computeHelper']);

class NoticeSelector extends HTMLElement {
  set selector(selector) {
    this._alert = this._alert || el('ha-alert', '', this);
    this._alert.alertType = 'warning';
    this._alert.textContent = selector[NOTICE_SELECTOR].text;
  }
}

class PointSelector extends WrappedSelector {
  _wrap() {
    const { options: all } = this._selector[POINT_SELECTOR];
    const other = this._context?.other;
    if (this._all !== all || this._other !== other) {
      [this._all, this._other] = [all, other];
      this._select = { select: { mode: 'dropdown', options: all.filter((o) => o.value !== other) } };
    }
    // dvě stejné hranice (z YAML): hodnota se nezobrazí a okno ji nechá vybrat znovu
    return { selector: this._select, value: this._value === other ? undefined : this._value };
  }

  reportValidity() {
    return !this._required || (!isEmpty(this._value) && this._value !== this._other);
  }
}

/** Pole šablony s poznámkou, jestli ji umí spočítat i historie grafu. */
class TemplateSelector extends WrappedSelector {
  disconnectedCallback() {
    clearTimeout(this._timer);
  }

  _wrap() {
    if (this._hass && this._checked !== this._value) {
      this._checked = this._value;
      clearTimeout(this._timer);
      this._note(null);
      if (isTemplate(this._value)) this._timer = setTimeout(() => this._check(this._value), 500);
    }
    return { selector: MULTILINE, value: this._value };
  }

  async _check(template) {
    const hass = this._hass;
    const { past: t } = stringsFor(hass.locale?.language);
    const { text, missing, imports, relative } = pastTemplate(template);
    if (missing.length)
      return this._note(
        'warning',
        `${t.missing(missing.map((name) => (name === 'states' ? t.all_states : name)).join(', '))} ${t.tip}`,
      );
    // co z textu nejde poznat, ukáže zkušební výpočet: místo hodnot z historie dostane šablona současné
    const now = await renderOnce(hass, template);
    let ok = false;
    if (now.error === undefined) {
      const entities = templateIds(hass, template, now.listeners.entities).map((id) => {
        const { state: s, attributes: a, last_updated: updated, last_changed: changed } = hass.states[id];
        return [id, pastEntity(hass, id, { s, a, t: Date.parse(updated) / 1000, changed: Date.parse(changed) / 1000 })];
      });
      ok = isPast(
        await renderOnce(hass, text, { now: Math.round(Date.now() / 1000), entities: Object.fromEntries(entities) }),
        relative,
      );
    }
    // chybu v samotné šabloně hlásí karta
    if (template !== this._value || now.error !== undefined) return;
    if (!ok) this._note('warning', `${t.present} ${t.tip}`);
    else this._note(imports ? 'info' : 'success', imports ? t.imports : t.supported);
  }

  _note(type, text) {
    this._alert = this._alert || el('ha-alert', '', this);
    this._alert.style.display = type ? 'block' : 'none';
    this._alert.style.marginTop = 'var(--ha-space-2, 8px)';
    this._alert.alertType = type || 'info';
    this._alert.textContent = text || '';
  }
}

class ListSelector extends WrappedSelector {
  constructor() {
    super();
    this.addEventListener('show-dialog', ({ detail: { dialogParams: params } }) => {
      if (!params?.schema) return;
      const { fields, actions, remove, history } = this._selector[LIST_SELECTOR];
      const ends = Object.values(this._context || {});
      const past = history && (!ends.length || (ends.includes('current') && new Set(ends).size > 1));
      const states = Object.values(this._hass.states);
      // atribut se nabízí jen u entit, které nějaký mají
      const withAttributes = {
        field: 'entity',
        operator: 'in',
        value: states.filter(hasAttributes).map((st) => st.entity_id),
      };
      const visible = {
        ...Object.fromEntries(Object.entries(fields).map(([name, f]) => [name, f.visible])),
        attribute: [
          fields.attribute.visible,
          { condition: 'or', conditions: [withAttributes, { field: 'attribute', operator: 'exists' }] },
        ],
      };
      const all = params.schema.map((field) => ({
        ...field,
        ...(past && field.name === 'value' && { selector: PAST_TEMPLATE }),
        context: fields[field.name]?.context,
        visible: visible[field.name],
      }));
      const isAction = (f) => ACTIONS.includes(f.name);
      params.schema = [
        ...all.filter((f) => !isAction(f)),
        group('actions_group', actions, actionsSchema(all.filter(isAction), remove)),
      ];
    });
  }

  _wrap() {
    const object = this._selector[LIST_SELECTOR];
    if (this._object?.object !== object) this._object = { object };
    return { selector: this._object, value: this._value };
  }
}

const VERSION = '1.16.3';

if (!customElements.get('interval-slider-card')) {
  console.info(`interval-slider-card v${VERSION}`);
  customElements.define('interval-slider-card', IntervalSliderCard);
  customElements.define('interval-slider-card-editor', IntervalSliderCardEditor);
  customElements.define(`ha-selector-${POINT_SELECTOR}`, PointSelector);
  customElements.define(`ha-selector-${LIST_SELECTOR}`, ListSelector);
  customElements.define(`ha-selector-${TEMPLATE_SELECTOR}`, TemplateSelector);
  customElements.define(`ha-selector-${NOTICE_SELECTOR}`, NoticeSelector);
  customElements.define(`ha-form-${ACTIONS_TYPE}`, OptionalActions);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'interval-slider-card',
    name: 'Interval slider',
    // výběr karet ji čte až při otevření; jazyk stránky nastavuje HA
    get description() {
      return stringsFor(document.documentElement.lang).description;
    },
    preview: true,
    // odkaz „?“ v okně editoru karty
    documentationURL: 'https://github.com/radimvejda/interval-slider-card/blob/main/docs/README.md',
  });
}
