import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMoment } from '../src/card/moment.js';

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86400;
const at = (text) => Date.parse(`${text}Z`) / 1000;

/** Text pro čas t v grafu od from do now, který má sloupce dlouhé step. */
const moment = (t, { from, step, now, ...locale }) => {
  const columns = [];
  for (let time = at(from); time < at(now); time += step) columns.push({ from: time, to: time + step });
  const profile = { language: 'cs', time_format: '24', date_format: 'language', time_zone: 'server', ...locale };
  return formatMoment(at(t), columns, { locale: profile, config: { time_zone: 'UTC' } }, at(now)).replace(/\s/g, ' ');
};

test('čas má přesnost podle délky sloupce, datum jen přes více dnů', () => {
  const now = '2026-12-29T18:00:00';
  const short = { from: '2026-12-29T17:40:00', step: 20, now };
  assert.equal(moment('2026-12-29T17:42:10', short), '17:42:10');
  assert.equal(moment('2026-12-29T13:42:10', { from: '2026-12-29T13:00:00', step: 17 * MINUTE, now }), '13:42');
  assert.equal(moment('2026-12-29T01:33:00', { from: '2026-12-28T22:00:00', step: 10 * MINUTE, now }), '29. 12. 1:33');
  assert.equal(moment('2026-12-27T14:00:00', { from: '2026-12-19T18:00:00', step: 4 * HOUR, now }), '27. 12. 14:00');
  assert.equal(moment('2026-12-05T12:00:00', { from: '2026-11-29T00:00:00', step: DAY, now }), '5. 12.');
});

test('rok se ukáže jen přes přelom roku', () => {
  const graph = { from: '2026-12-30T00:00:00', step: 4 * HOUR, now: '2027-01-02T12:00:00' };
  assert.equal(moment('2026-12-31T14:00:00', graph), '31. 12. 2026 14:00');
});

test('průběh, který skončil dřív než dnes, má datum', () => {
  const columns = [{ from: at('2026-12-28T10:00:00'), to: at('2026-12-28T10:10:00') }];
  const hass = { locale: { language: 'cs', time_format: '24', time_zone: 'server' }, config: { time_zone: 'UTC' } };
  const text = formatMoment(at('2026-12-28T10:05:00'), columns, hass, at('2026-12-29T18:00:00'));
  assert.equal(text.replace(/\s/g, ' '), '28. 12. 10:05');
});

test('hodiny a datum se řídí profilem uživatele', () => {
  const graph = { from: '2026-12-26T00:00:00', step: 4 * HOUR, now: '2026-12-29T18:00:00', language: 'en' };
  assert.equal(moment('2026-12-27T14:00:00', { ...graph, time_format: '12' }), '12/27 2:00 PM');
  assert.equal(moment('2026-12-27T14:00:00', { ...graph, date_format: 'DMY' }), '27/12 14:00');
  assert.equal(moment('2026-12-27T14:00:00', { ...graph, date_format: 'YMD' }), '12/27 14:00');
});
