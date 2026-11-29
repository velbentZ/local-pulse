import { expect, test } from 'vitest';
import { parse, stringify } from 'yaml';
import { collectionSchema, environmentSchema, requestSchema } from '@localpulse/shared';

test('round-trips versioned workspace YAML through the public package', () => {
  const request = requestSchema.parse(parse(`
version: 1
name: List items
method: GET
url: "{{baseUrl}}/items"
headers:
  - {key: Accept, value: application/json, enabled: true}
query:
  - {key: tag, value: red, enabled: true}
  - {key: tag, value: blue, enabled: false}
auth: {kind: bearer, token: "{{token}}"}
body: {kind: none}
`));
  expect(request.query).toEqual([
    { key: 'tag', value: 'red', enabled: true },
    { key: 'tag', value: 'blue', enabled: false },
  ]);
  expect(request.url).toBe('{{baseUrl}}/items');
  expect(requestSchema.parse(parse(stringify(request)))).toEqual(request);

  const collection = collectionSchema.parse(parse('version: 1\nname: Example\n'));
  expect(collectionSchema.parse(parse(stringify(collection)))).toEqual(collection);

  const environment = environmentSchema.parse(parse(`
version: 1
name: Development
variables:
  token: {secret: dev.token}
  baseUrl: http://127.0.0.1:8080
`));
  expect(environment.variables['token']).toEqual({ secret: 'dev.token' });
  expect(environmentSchema.parse(parse(stringify(environment)))).toEqual(environment);
});
