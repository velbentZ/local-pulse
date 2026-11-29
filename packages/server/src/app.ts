import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { reply } from './api-response.js';
import { createLocalAccess, singleHeader } from './local-access.js';
import { sendRequest } from './send-route.js';

export function createApp(options: { developmentHost?: string } = {}): Server {
  const access = createLocalAccess(options.developmentHost);
  return createServer((request, response) => {
    if (!access.allows(request)) {
      reply(response, 403, { error: 'Local API access denied' }, true);
      return;
    }
    if (request.url === '/api/health' && request.method === 'GET') {
      reply(response, 200, { status: 'ok' });
      return;
    }
    if (request.url === '/api/session' && request.method === 'GET') {
      if (singleHeader(request, 'x-localpulse-bootstrap') !== '1') {
        reply(response, 403, { error: 'Local API access denied' });
      } else {
        reply(response, 200, { token: access.token });
      }
      return;
    }
    if (request.url === '/api/send' && request.method === 'POST') {
      if (!access.authenticates(request)) {
        reply(response, 401, { error: 'Local API token required' }, true);
      } else {
        void sendRequest(request, response);
      }
      return;
    }
    reply(response, 404, { error: 'Not found' });
  });
}
