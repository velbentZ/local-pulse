import { expect, test } from 'vitest';
import { buildSnippet, newDraft, validateLocation } from '../src/draft';

test('leaves Basic authentication secrets replaceable, including indirect references', () => {
  const draft = { ...newDraft(), url: '{{origin}}/check',
    auth: { kind: 'basic' as const, username: 'tester', password: '{{login}}' } };
  const environment = { version: 1 as const, name: 'Dev', variables: {
    origin: 'https://example.test', login: 'prefix-{{credential}}', credential: { secret: 'local-key' },
  } };
  for (const format of ['curl', 'fetch', 'axios'] as const) {
    const snippet = buildSnippet(draft, environment, format);
    expect(snippet).toContain('https://example.test/check');
    expect(snippet).toContain('Basic LOCALPULSE_SECRET_BASIC_AUTH');
    expect(snippet).not.toContain('local-key');
  }
});

test('rejects path traversal, reserved IDs and the collection metadata path before a write', () => {
  expect(() => validateLocation({ collection: 'demo', path: 'folder/check' })).not.toThrow();
  for (const path of ['../check', 'folder//check', 'folder%2fcheck', 'collection', 'folder/con']) {
    expect(() => validateLocation({ collection: 'demo', path })).toThrow();
  }
});
