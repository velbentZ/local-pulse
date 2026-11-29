import { expect, test } from 'vitest';
import { selectJsonPath } from '../src/index.js';

test('selects root, fields, quoted names, array indices and ordered wildcard matches', () => {
  const value = { items: [{ 'a.b': null }, { 'a.b': 2 }, {}], "a'b": true };
  expect(selectJsonPath(value, '$')).toEqual([value]);
  expect(selectJsonPath(value, '$.items[*]["a.b"]')).toEqual([null, 2]);
  expect(selectJsonPath(value, "$.items[1]['a.b']")).toEqual([2]);
  expect(selectJsonPath(value, String.raw`$['a\'b']`)).toEqual([true]);
  expect(selectJsonPath(value, '$.items[8]')).toEqual([]);
});

test('reads only own JSON fields and rejects scripting and unsupported syntax', () => {
  const value = JSON.parse('{"__proto__":{"own":true},"items":[1]}');
  expect(selectJsonPath(value, '$.__proto__.own')).toEqual([true]);
  expect(selectJsonPath(value, '$.constructor')).toEqual([]);
  expect(selectJsonPath(value, '$.items.length')).toEqual([]);
  for (const path of ['$..own', '$[?(@.x)]', '$[1:2]', '$[0,1]', '$[(1)]', '$[01]', '$.items.', 'items']) {
    expect(() => selectJsonPath(value, path)).toThrow();
  }
});

test('bounds segment count and intermediate matches', () => {
  expect(() => selectJsonPath({}, '$' + '.a'.repeat(33))).toThrow(/limit/);
  expect(() => selectJsonPath(Array(1001).fill(null), '$[*].missing')).toThrow(/limit/);
});
