import { expect, test } from 'vitest';
import * as shared from '../src/index.js';

const infer = (value: Parameters<typeof shared.inferJsonShape>[0]) => {
  expect(shared.inferJsonShape).toBeTypeOf('function');
  return shared.inferJsonShape(value);
};

test('separates absent fields from null, even within nested arrays', () => {
  expect(infer([
    { rows: [] },
    { rows: [{ id: 1, name: null }, { id: 2, info: { active: true } }] },
    { rows: [{ id: 3, name: 'Ada', info: {} }] },
  ])).toEqual({
    kind: 'array',
    element: { kind: 'object', fields: [{
      key: 'rows', optional: false, shape: { kind: 'array', element: {
        kind: 'object', fields: [
          { key: 'id', optional: false, shape: { kind: 'integer' } },
          { key: 'info', optional: true, shape: { kind: 'object', fields: [
            { key: 'active', optional: true, shape: { kind: 'boolean' } },
          ] } },
          { key: 'name', optional: true, shape: {
            kind: 'union', variants: [{ kind: 'string' }, { kind: 'null' }],
          } },
        ],
      } },
    }] },
  });
});

test('deduplicates mixed types, widens numbers, and infers unknown for empty arrays', () => {
  expect(infer([1, 2, 2.5, false, '', true, null, []])).toEqual({
    kind: 'array', element: { kind: 'union', variants: [
      { kind: 'boolean' }, { kind: 'number' }, { kind: 'string' },
      { kind: 'array', element: { kind: 'unknown' } }, { kind: 'null' },
    ] },
  });
});

test('stabilizes output regardless of object key and sample order', () => {
  const sample = [{ z: null, b: 1 }, { b: 2, a: [1, true] }];
  expect(infer(sample)).toEqual(infer([{ a: [true, 1], b: 2 }, { b: 1, z: null }]));
});

test('rejects inputs whose shape is too deep or too expensive to infer', () => {
  let deep: shared.JsonValue = 0;
  for (let i = 0; i < 100; i++) deep = [deep];
  expect(() => infer(deep)).toThrow(/depth/i);
  expect(() => infer(Array<number>(50_000).fill(0))).toThrow(/size/i);
});
