import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cs } from '../src/strings/cs.js';
import { en } from '../src/strings/en.js';

/** Cesty ke všem textům, třeba labels.title. */
const paths = (texts, prefix = '') =>
  Object.entries(texts).flatMap(([key, value]) =>
    typeof value === 'object' ? paths(value, `${prefix}${key}.`) : `${prefix}${key}`,
  );

test('čeština a angličtina mají stejné texty', () => {
  assert.deepEqual(paths(cs).sort(), paths(en).sort());
});
