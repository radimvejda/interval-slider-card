import { domainOf } from '../ha/entities.js';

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
export const pastTemplate = (template) => {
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
export const renderOnce = (hass, template, past) =>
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
export const isPast = ({ error, listeners: l }, relative) =>
  error === undefined && !(l.all || (l.time && !relative) || l.domains.length || l.entities.length);

/** Entity, na kterých záleží výsledek šablony: ty, které HA sleduje (tracked), a ty, které jsou v ní napsané. */
export const templateIds = (hass, template, tracked = []) =>
  [...new Set([...tracked, ...(template.match(/\b[a-z_]+\.\w+/g) || [])])].filter((id) => id in hass.states);

/** Entita pro zpětný výpočet: stav a atributy ze záznamu, jednotka a zaokrouhlení ze současnosti (historie je nemá). */
export const pastEntity = (hass, id, { s: state, a: attributes, t: updated, changed }) => {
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
