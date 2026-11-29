import type { IncomingMessage, ServerResponse } from 'node:http';
import { reply } from './api-response.js';
import { WorkspaceError } from './workspace/paths.js';
import type { WorkspaceStore } from './workspace/store.js';
import { moveTarget, readWorkspaceJson, replyWorkspaceError } from './workspace-response.js';

const base = '/api/collections';

export function isCollectionRoute(url: string | undefined): boolean {
  return url === base || (url?.startsWith(base + '/') ?? false);
}

export async function serveCollections(request: IncomingMessage, response: ServerResponse, store: WorkspaceStore) {
  try {
    const path = request.url!;
    if (path === base) {
      if (request.method === 'GET') reply(response, 200, { collections: await store.listCollections() });
      else reply(response, 405, { error: 'Method not supported' }, true);
      return;
    }
    // Use the raw path from Node. IDs have no escapes; do not normalize dot
    // segments, collapse slashes, or decode a slash into a group separator.
    const [id, segment, ...parts] = path.slice(base.length + 1).split('/');
    if (!id || (segment !== undefined && ((segment !== 'requests' && segment !== 'groups') || !parts.length))) {
      throw new WorkspaceError('invalid_path');
    }
    const requestPath = parts.join('/');
    const isRequest = segment === 'requests';
    if (segment === 'groups') {
      switch (request.method) {
        case 'POST':
          await store.createGroup(id, requestPath);
          reply(response, 201, { path: requestPath });
          break;
        case 'PATCH': {
          const target = moveTarget(await readWorkspaceJson(request));
          await store.moveGroup(id, requestPath, target);
          reply(response, 200, { path: target });
          break;
        }
        case 'DELETE':
          await store.deleteGroup(id, requestPath);
          reply(response, 200, { deleted: true });
          break;
        default:
          reply(response, 405, { error: 'Method not supported' }, true);
      }
      return;
    }
    switch (request.method) {
      case 'GET':
        reply(response, 200, isRequest ? await store.getRequest(id, requestPath) : await store.getCollection(id));
        return;
      case 'POST':
      case 'PUT': {
        const value = await readWorkspaceJson(request);
        const create = request.method === 'POST';
        const result = isRequest
          ? await (create ? store.createRequest(id, requestPath, value) : store.replaceRequest(id, requestPath, value))
          : await (create ? store.createCollection(id, value) : store.replaceCollection(id, value));
        reply(response, create ? 201 : 200, result);
        return;
      }
      case 'PATCH': {
        const target = moveTarget(await readWorkspaceJson(request));
        if (isRequest) await store.moveRequest(id, requestPath, target);
        else await store.moveCollection(id, target);
        reply(response, 200, { path: target });
        return;
      }
      case 'DELETE':
        if (isRequest) await store.deleteRequest(id, requestPath);
        else await store.deleteCollection(id);
        reply(response, 200, { deleted: true });
        return;
      default:
        reply(response, 405, { error: 'Method not supported' }, true);
    }
  } catch (error) {
    replyWorkspaceError(response, error);
  }
}
