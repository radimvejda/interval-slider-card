import { isNum } from '../utils.js';

// entity, které umí úchyt ovládat: služba, její parametr a atribut s hodnotou (jinak je hodnota ve stavu)
export const CONTROLS = {
  number: ['number.set_value', 'value'],
  input_number: ['input_number.set_value', 'value'],
  climate: ['climate.set_temperature', 'temperature', 'temperature'],
  fan: ['fan.set_percentage', 'percentage', 'percentage'],
  cover: ['cover.set_cover_position', 'position', 'current_position'],
  valve: ['valve.set_valve_position', 'position', 'current_position'],
  humidifier: ['humidifier.set_humidity', 'humidity', 'humidity'],
  water_heater: ['water_heater.set_temperature', 'temperature', 'temperature'],
};

export const domainOf = (entity) => entity.split('.')[0];
export const controlled = (p) => !!p.entity && domainOf(p.entity) in CONTROLS;
export const isPercentage = (entity) => ['fan', 'cover', 'valve'].includes(domainOf(entity));

/** Rozsah entity z jejích atributů; ventilátor, roleta a ventil mají v HA vždy procenta. */
export const entityRange = (entity, a = {}) => {
  const [min, max] = isPercentage(entity)
    ? [0, 100]
    : [a.min ?? a.min_temp ?? a.min_humidity, a.max ?? a.max_temp ?? a.max_humidity];
  return { min: isNum(min) ? Number(min) : null, max: isNum(max) ? Number(max) : null };
};

export const hasRange = (st) =>
  !!st && Object.values(entityRange(st.entity_id, st.attributes)).every((x) => x !== null);
export const isDown = (st) => ['unavailable', 'unknown'].includes(st?.state);
