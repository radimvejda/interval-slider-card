import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalize, templatesIn } from '../src/config/normalize.js';
import { sanitize } from '../src/config/sanitize.js';

test('překlep o jeden znak se opraví a nahlásí', () => {
  const { config, notes, unknown } = sanitize({ titel: 'Car', graph: { chart_type: 'lin' } });
  assert.equal(config.title, 'Car');
  assert.equal(config.graph.chart_type, 'line');
  assert.equal(notes.length, 2);
  assert.equal(unknown.length, 0);
});

test('neznámá volba v konfiguraci zůstane a nahlásí se', () => {
  const { config, notes, unknown } = sanitize({ something: 1, min: { show_handle: false } });
  assert.equal(config.something, 1);
  assert.equal(notes.length, 0);
  assert.deepEqual(unknown.map((x) => x.text).sort(), ['key_not_here', 'key_unknown']);
});

test('bod může být číslo, entita, šablona nebo objekt', () => {
  const c = normalize({
    min: 0,
    start: 'sensor.a',
    current: '{{ 5 }}',
    target: { entity: 'sensor.b', entities: ['sensor.c'] },
  });
  assert.deepEqual(c.min, { value: 0 });
  assert.deepEqual(c.start, { entity: 'sensor.a' });
  assert.deepEqual(c.current, { value: '{{ 5 }}' });
  assert.deepEqual(c.target.entities, [{ entity: 'sensor.c' }]);
  assert.deepEqual(c.max, {});
});

test('šablony se najdou v bodech, intervalech i barvách', () => {
  const c = normalize({
    current_color: '{{ color }}',
    current: { entity: 'sensor.a', entities: ['{{ value }}'] },
    intervals: [{ from: 'min', to: 'max', label: '{{ label }}' }],
  });
  assert.deepEqual([...templatesIn(c).keys()], ['{{ color }}', '{{ value }}', '{{ label }}']);
});
