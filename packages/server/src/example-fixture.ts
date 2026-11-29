import { createServer } from 'node:http';
import { reply } from './api-response.js';

export const examplePort = 4311;

export function createExampleFixture() {
  return createServer((request, response) => {
    const [path, query] = (request.url ?? '').split(/\?(.*)/s, 2);
    if (request.method !== 'GET' || path !== '/status') {
      reply(response, 404, { error: 'Not found' });
      return;
    }
    reply(response, 200, {
      status: 'ok',
      tags: new URLSearchParams(query).getAll('tag'),
      items: [{ id: 1, name: 'Local fixture' }],
    });
  });
}
