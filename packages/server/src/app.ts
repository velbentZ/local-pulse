import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { reply } from './api-response.js';
import { createLocalAccess, singleHeader } from './local-access.js';
import { sendRequest } from './send-route.js';

import { isCollectionRoute, serveCollections } from './workspace-route.js';
import { WorkspaceStore } from './workspace/store.js';

export function createApp(options: { developmentHost?: string; workspaceRoot?: string } = {}): Server {
  const access = createLocalAccess(options.developmentHost);
  const workspace = new WorkspaceStore(resolve(options.workspaceRoot ?? '.localpulse'));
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
    const send = request.url === '/api/send' && request.method === 'POST';
    if (send || isCollectionRoute(request.url)) {
      if (!access.authenticates(request)) {
        reply(response, 401, { error: 'Local API token required' }, true);
      } else if (send) {
        void sendRequest(request, response);
      } else {
        void serveCollections(request, response, workspace);
      }
      return;
    }
    reply(response, 404, { error: 'Not found' });
  });
}
