import type { IncomingMessage, ServerResponse } from 'node:http';
import { reply } from './api-response.js';
import { moveTarget, readWorkspaceJson, replyWorkspaceError } from './workspace-response.js';
import type { EnvironmentStore } from './workspace/environments.js';
import type { HistoryStore } from './workspace/history.js';

const base = '/api/environments';

export function isEnvironmentRoute(url: string | undefined): boolean {
  return url === base || (url?.startsWith(base + '/') ?? false);
}

export async function serveEnvironments(request: IncomingMessage, response: ServerResponse, store: EnvironmentStore) {
  try {
    const path = request.url!;
    if (path === base) {
      if (request.method === 'GET') reply(response, 200, { environments: await store.list() });
      else reply(response, 405, { error: 'Method not supported' }, true);
      return;
    }
    const id = path.slice(base.length + 1);
    switch (request.method) {
      case 'GET':
        reply(response, 200, await store.get(id));
        return;
      case 'POST':
      case 'PUT': {
        const create = request.method === 'POST';
        const document = await store.put(id, await readWorkspaceJson(request), create);
        reply(response, create ? 201 : 200, document);
        return;
      }
      case 'PATCH': {
        const target = moveTarget(await readWorkspaceJson(request));
        await store.move(id, target);
        reply(response, 200, { path: target });
        return;
      }
      case 'DELETE':
        await store.delete(id);
        reply(response, 200, { deleted: true });
        return;
      default:
        reply(response, 405, { error: 'Method not supported' }, true);
    }
  } catch (error) {
    replyWorkspaceError(response, error);
  }
}

export async function serveHistory(request: IncomingMessage, response: ServerResponse, history: HistoryStore) {
  if (request.method !== 'GET') {
    reply(response, 405, { error: 'Method not supported' }, true);
    return;
  }
  try {
    reply(response, 200, await history.list());
  } catch (error) {
    replyWorkspaceError(response, error);
  }
}
