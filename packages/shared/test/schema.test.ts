import { describe, expect, test } from 'vitest';
import { collectionSchema, environmentSchema, requestSchema } from '../src/index.js';

const request = {
  version: 1,
  name: 'Create item',
  method: 'POST',
  url: '{{baseUrl}}/items',
  query: [],
  headers: [],
  auth: { kind: 'none' },
  body: { kind: 'none' },
};

describe('version 1 documents', () => {
  test('validates collection metadata without an embedded request tree', () => {
    expect(collectionSchema.parse({ version: 1, name: 'Examples', description: 'Demo' }))
      .toEqual({ version: 1, name: 'Examples', description: 'Demo' });
    expect(collectionSchema.safeParse({ version: 1, name: '   ' }).success).toBe(false);
    expect(collectionSchema.safeParse({ version: 1, name: 'Demo', requests: [] }).success).toBe(false);
  });

  test('accepts template URLs and preserves unfinished JSON drafts', () => {
    const draft = { ...request, body: { kind: 'json', text: '{' } };
    expect(requestSchema.parse(draft)).toEqual(draft);
  });

  test.each([
    { version: 2 },
    { method: 'BAD METHOD' },
    { url: '' },
    { auth: { kind: 'bearer' } },
    { auth: { kind: 'basic', username: 'demo' } },
    { auth: { kind: 'apiKey', in: 'path', name: 'key', value: 'x' } },
    { body: { kind: 'form', fields: [{ key: 'x', value: 1, enabled: true }] } },
    { unexpected: true },
  ])('rejects malformed request fields %o', (change) => {
    expect(requestSchema.safeParse({ ...request, ...change }).success).toBe(false);
  });

  test.each([
    { auth: { kind: 'bearer', token: '{{token}}' } },
    { auth: { kind: 'basic', username: '{{user}}', password: '{{password}}' } },
    { auth: { kind: 'apiKey', in: 'query', name: 'api_key', value: '{{token}}' } },
    { body: { kind: 'raw', text: 'hello', contentType: 'text/plain' } },
    { body: { kind: 'form', fields: [{ key: 'name', value: '{{user}}', enabled: true }] } },
  ])('preserves valid request variants %o', (change) => {
    const draft = { ...request, ...change };
    expect(requestSchema.parse(draft)).toEqual(draft);
  });

  test('accepts named variables and secret references only', () => {
    const environment = {
      version: 1, name: 'Local',
      variables: { baseUrl: 'http://127.0.0.1:8080', token: { secret: 'dev.token' } },
    };
    expect(environmentSchema.parse(environment)).toEqual(environment);
    expect(environmentSchema.safeParse({ ...environment, variables: { token: 1 } }).success).toBe(false);
    expect(environmentSchema.safeParse({ ...environment, variables: { 'bad key': 'x' } }).success).toBe(false);
    expect(environmentSchema.safeParse({ ...environment, variables: { token: { secret: '' } } }).success)
      .toBe(false);
    expect(environmentSchema.safeParse({
      ...environment, variables: JSON.parse('{"__proto__":"x"}'),
    }).success).toBe(false);
  });
});
