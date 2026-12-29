import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPast, pastTemplate } from '../src/history/templates.js';

/** Přepsaná šablona bez maker, která ji předcházejí. */
const rewrite = (template) => pastTemplate(template).text.split('as_function -%}').pop();

test('čtení stavů a času se nahradí hodnotami z historie', () => {
  assert.equal(rewrite("{{ states('sensor.a') }}"), "{{ past__states('sensor.a') }}");
  assert.equal(rewrite('{{ states.sensor.a.state }}'), "{{ past__object('sensor.a').state }}");
  assert.equal(rewrite("{{ 'sensor.a' | states }}"), "{{ 'sensor.a' | apply(past__states) }}");
  assert.equal(rewrite('{{ now().hour }}'), '{{ past__now().hour }}');
});

test('text a řetězce mimo volání zůstanou', () => {
  assert.equal(rewrite("now() {{ 'states(1)' }}"), "now() {{ 'states(1)' }}");
});

test('funkce, které zpětně spočítat nejdou, se nahlásí', () => {
  assert.deepEqual(pastTemplate("{{ expand('group.a') }}").missing, ['expand']);
  assert.deepEqual(pastTemplate("{{ states('sensor.a') }}").missing, []);
  assert.equal(pastTemplate("{% from 'a.jinja' import b %}").imports, true);
});

test('výsledek, který sáhl na současný stav, neplatí', () => {
  const listeners = { all: false, time: false, domains: [], entities: [] };
  assert.equal(isPast({ listeners }), true);
  assert.equal(isPast({ listeners: { ...listeners, entities: ['sensor.a'] } }), false);
  assert.equal(isPast({ error: 'x' }), false);
});
