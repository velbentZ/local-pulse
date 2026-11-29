import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import type { DiagnosisConfig } from './diagnosis.js';
import { reply } from './api-response.js';
import { isEnvironmentRoute, serveEnvironments, serveHistory } from './environment-route.js';
import { createLocalAccess, singleHeader } from './local-access.js';
import { sendRequest } from './send-route.js';
import { isCollectionRoute, serveCollections } from './workspace-route.js';
import { EnvironmentStore } from './workspace/environments.js';
import { WorkspaceQueue } from './workspace/files.js';
import { HistoryStore } from './workspace/history.js';
import { WorkspaceStore } from './workspace/store.js';
import { selectWebFile, serveWeb } from './web-distribution.js';

export function createApp(options: { developmentHost?: string; workspaceRoot?: string; webRoot?: string; diagnosis?: DiagnosisConfig } = {}): Server {
  const access = createLocalAccess(options.developmentHost);
  const root = resolve(options.workspaceRoot ?? '.localpulse');
  const queue = new WorkspaceQueue();
  const workspace = new WorkspaceStore(root, queue);
  const environments = new EnvironmentStore(root, queue);
  const history = new HistoryStore(root, queue);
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
    const collection = isCollectionRoute(request.url);
    const environment = isEnvironmentRoute(request.url);
    const historyRoute = request.url === '/api/history';
    if (send || collection || environment || historyRoute) {
      if (!access.authenticates(request)) {
        reply(response, 401, { error: 'Local API token required' }, true);
      } else if (send) {
        void sendRequest(request, response, environments, history, options.diagnosis);
      } else if (collection) {
        void serveCollections(request, response, workspace);
      } else if (environment) {
        void serveEnvironments(request, response, environments);
      } else {
        void serveHistory(request, response, history);
      }
      return;
    }
    const webFile = options.webRoot && (request.method === 'GET' || request.method === 'HEAD')
      ? selectWebFile(request.url)
      : undefined;
    if (options.webRoot && webFile) {
      void serveWeb(request, response, options.webRoot, webFile);
      return;
    }
    reply(response, 404, { error: 'Not found' });
  });
}
