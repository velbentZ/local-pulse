import { describe, expect, it } from 'vitest';
import * as shared from '../src/index.js';

describe('interpolateTemplate', () => {
  it('expands chained and repeated names while keeping ordinary braces', () => {
    const variables = { 'base.url': 'https://{{ host }}', host: 'example.test', 'part-1': 'items' };
    expect(shared.interpolateTemplate('{{ base.url }}/{{part-1}}/{{ part-1 }} {literal}', variables))
      .toBe('https://example.test/items/items {literal}');
  });

  it('allows empty strings and checks own keys only', () => {
    expect(shared.interpolateTemplate('a{{empty}}z', { empty: '' })).toBe('az');
    expect(() => shared.interpolateTemplate('{{constructor}}', {})).toThrow(/constructor/);
  });

  it('reports the path to a missing variable', () => {
    expect(() => shared.interpolateTemplate('{{root}}', { root: '{{middle}}', middle: '{{missing}}' }))
      .toThrow(/root.*middle.*missing/);
  });

  it('reports the chain in a cycle', () => {
    expect(() => shared.interpolateTemplate('{{a}}', { a: '{{b}}', b: '{{a}}' }))
      .toThrow(/a.*b.*a/);
  });

  it('stops pathological depth and expansion', () => {
    const chain = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`k${i}`, `{{k${i + 1}}}`]));
    expect(() => shared.interpolateTemplate('{{k0}}', chain)).toThrow(/depth/i);
    expect(() => shared.interpolateTemplate('{{a}}{{a}}', { a: 'x'.repeat(5 * 1024 * 1024) }))
      .toThrow(/size/i);
  });
});


it('leaves literal variables opaque when referenced through a nested template', () => {
  const variables = { auth: 'Bearer {{ token }}', token: { literal: '{{missing}}' } };
  expect(shared.interpolateTemplate('{{auth}}/{{token}}', variables)).toBe('Bearer {{missing}}/{{missing}}');
});
