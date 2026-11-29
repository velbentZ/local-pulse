import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import * as shared from '../src/index.js';

const yamlRequest = `
version: 1
name: Create a café
method: POST
url: 'https://{{host}}/items?tag=original%20value#client-only'
query:
  - { key: '{{param}}', value: 'a+b c', enabled: true }
  - { key: tag, value: '{{word}}', enabled: true }
  - { key: tag, value: '{{missing}}', enabled: false }
headers:
  - { key: '{{header}}', value: one, enabled: true }
  - { key: X-Trace, value: '{{word}}', enabled: true }
  - { key: X-Off, value: '{{missing}}', enabled: false }
  - { key: authorization, value: superseded, enabled: true }
auth: { kind: bearer, token: '{{token}}' }
body: { kind: json, text: '{"name":"{{word}}"}' }
`;
const base = shared.requestSchema.parse(parse(yamlRequest));
const variables = {
  host: '{{domain}}', domain: 'api.example.test', param: 'tag', word: 'café',
  header: 'X-Trace', token: 'example-token',
};
const simple = {
  ...base, url: 'https://example.test', headers: [], query: [],
  auth: { kind: 'none' } as const, body: { kind: 'none' } as const,
};

describe('materializeRequest', () => {
  it('turns a validated YAML draft into an ordered wire request', () => {
    expect(shared.materializeRequest(base, variables)).toEqual({
      method: 'POST',
      url: 'https://api.example.test/items?tag=original%20value&tag=a%2Bb+c&tag=caf%C3%A9',
      headers: [
        ['X-Trace', 'one'], ['X-Trace', 'café'], ['Authorization', 'Bearer example-token'],
        ['Content-Type', 'application/json'],
      ],
      body: '{"name":"café"}',
    });
    expect(base.auth).toEqual({ kind: 'bearer', token: '{{token}}' });
  });

  it('encodes form duplicates and query API keys and respects an explicit content type', () => {
    expect(shared.materializeRequest({
      ...simple, auth: { kind: 'apiKey', in: 'query', name: '{{name}}', value: 'a&b' },
      headers: [{ key: 'content-type', value: 'application/custom', enabled: true }],
      body: { kind: 'form', fields: [
        { key: 'item', value: '{{word}}', enabled: true },
        { key: 'item', value: '', enabled: true },
        { key: '{{missing}}', value: '', enabled: false },
      ] },
    }, { ...variables, name: 'api key' })).toEqual({
      method: 'POST',
      url: 'https://example.test/?api+key=a%26b',
      headers: [['content-type', 'application/custom']],
      body: 'item=caf%C3%A9&item=',
    });
  });

  it('encodes non-ASCII Basic credentials as UTF-8', () => {
    expect(shared.materializeRequest({
      ...simple, auth: { kind: 'basic', username: 'café', password: '{{pw}}' },
    }, { pw: 'secret' }).headers).toEqual([['Authorization', 'Basic Y2Fmw6k6c2VjcmV0']]);
  });

  it('preserves an empty raw body and applies its declared media type', () => {
    expect(shared.materializeRequest({
      ...simple, body: { kind: 'raw', text: '', contentType: '{{type}}' },
    }, { type: 'text/plain' })).toMatchObject({ body: '', headers: [['Content-Type', 'text/plain']] });
  });

  it('rejects malformed JSON without echoing interpolated values', () => {
    expect(() => shared.materializeRequest({
      ...simple, body: { kind: 'json', text: '{ "{{token}}"' },
    }, variables)).toThrow(/^Invalid JSON request body$/);
  });

  it.each(['file:///tmp/test', '/relative', 'https://example:secret@example.test'])(
    'rejects a non-HTTP target, relative target or user info: %s',
    (url) => expect(() => shared.materializeRequest({ ...simple, url })).toThrow(/URL/),
  );

  it('rejects line breaks introduced by an enabled header variable', () => {
    expect(() => shared.materializeRequest({
      ...simple, headers: [{ key: 'X-Trace', value: '{{line}}', enabled: true }],
    }, { line: 'a\r\nb' })).toThrow(/header/i);
  });
});
