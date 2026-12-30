import assert from 'node:assert/strict';
import { test } from 'node:test';
import { graphSegments, timeColumns, valueColumns } from '../src/graph/columns.js';
import { mergeHistory, recordAt, sessionStart, toTime } from '../src/graph/time.js';

const HOUR = 3600;

test('sloupec na časové ose je průměr za svou dobu, i s nulami', () => {
  const intensity = [
    { t: 0, v: 10 },
    { t: 50, v: 0 },
    { t: 100, v: 10 },
  ];
  const graph = timeColumns(intensity, { from: 0, until: 200, anchor: 0, x: 0, scale: 1, pitch: 100, gap: 0 });
  assert.equal(graph.max, 10);
  assert.deepEqual(
    graph.columns.map((c) => c.above),
    [0.5, 1],
  );
});

test('na ose hodnot patří intenzita k místu, kterým hodnota procházela', () => {
  const level = [
    { t: 0, v: 0 },
    { t: 100, v: 50 },
    { t: 200, v: 100 },
  ];
  const intensity = [
    { t: 0, v: 5 },
    { t: 100, v: -10 },
  ];
  const segments = graphSegments(level, intensity, 0, 200);
  const graph = valueColumns(segments, 0, 100, { toX: (v) => v, pitch: 50, gap: 0 });
  assert.deepEqual(
    graph.columns.map((c) => [c.above, c.below]),
    [
      [0.5, 0],
      [0, 1],
    ],
  );
});

test('průběh začíná, když hodnota opustila start', () => {
  const level = [20, 20, 21, 30].map((v, i) => ({ t: i * 10, v }));
  assert.equal(sessionStart(level, [], 20, 30, 0), 20);
});

test('intenzita z doby před začátkem průběhu se do sloupců nepočítá', () => {
  // hodnota klesla na 54, chvíli stála, pak dvakrát s přestávkou stoupala
  const level = [
    { t: 0, v: 55 },
    { t: 100, v: 54 },
    { t: 500, v: null },
    { t: 510, v: 54 },
    { t: 600, v: 55 },
  ];
  const intensity = [
    { t: 0, v: -15 },
    { t: 200, v: null },
    { t: 400, v: 5 },
    { t: 450, v: 0 },
    { t: 550, v: 5 },
  ];
  const bars = (since) =>
    valueColumns(graphSegments(level, intensity, since, 610), 54, 55, { toX: (v) => v * 16, pitch: 8, gap: 2 });
  const since = sessionStart(level, intensity, 54, 55, 0.5, true);
  assert.equal(since, 200);
  // začátek z historie i nastavený
  for (const { columns, max } of [bars(since), bars(390)]) {
    assert.equal(max, 5);
    assert.deepEqual(
      columns.map((c) => [c.above, c.below]),
      [
        [1, 0],
        [1, 0],
      ],
    );
  }
  assert.equal(bars(390).columns[0].from, 390);
});

test('průběh nezačíná intenzitou s opačným znaménkem', () => {
  const level = [
    { t: 0, v: 55 },
    { t: 100, v: 54 },
    { t: 600, v: 55 },
  ];
  const intensity = [
    { t: 0, v: -15 },
    { t: 400, v: 5 },
  ];
  assert.equal(sessionStart(level, intensity, 54, 55, 0.5), 400);
  assert.equal(sessionStart(level, intensity, 54, 55, 0.5, true), 400);
});

test('historie drží jeden záznam před začátkem', () => {
  const list = mergeHistory([{ t: 1 }, { t: 2 }, { t: 3 }], [{ t: 4 }], 2.5);
  assert.deepEqual(
    list.map((e) => e.t),
    [2, 3, 4],
  );
  assert.equal(recordAt(list, 3.5).t, 3);
  assert.equal(recordAt(list, 1), undefined);
});

test('čas může být datum, unixový čas nebo doba', () => {
  const at = { changed: 10 * HOUR, dir: 1, near: 10 * HOUR };
  assert.equal(toTime('1970-01-01T01:00:00Z', at), HOUR);
  assert.equal(toTime('1700000000', at), 1700000000);
  assert.equal(toTime('1:30', { ...at, unit: 'h' }), 11.5 * HOUR);
  assert.equal(toTime('90', { ...at, unit: 'min', dir: -1 }), 8.5 * HOUR);
  assert.equal(toTime('nesmysl', at), null);
});
