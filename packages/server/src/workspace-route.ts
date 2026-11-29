import type { IncomingMessage, ServerResponse } from 'node:http';
import { ApiBodyError, readJson, reply } from './api-response.js';
import { singleHeader } from './local-access.js';
import { WorkspaceError } from './workspace/paths.js';
import type { WorkspaceStore } from './workspace/store.js';

const statusFor = { invalid_document: 400, invalid_path: 400, not_found: 404, conflict: 409 } as const;
const base = '/api/collections';

export function isCollectionRoute(url: string | undefined): boolean {
  return url === base || (url?.startsWith(base + '/') ?? false);
}

export async function readWorkspaceJson(request: IncomingMessage): Promise<unknown> {
  const type = singleHeader(request, 'content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (type !== 'application/json') throw new ApiBodyError(415);
  return readJson(request);
}

export function moveTarget(value: unknown): string {
  if (typeof value !== 'object' || value === null || Object.keys(value).length !== 1
    || !Object.hasOwn(value, 'path') || !('path' in value) || typeof value.path !== 'string') {
    throw new WorkspaceError('invalid_document');
  }
  return value.path;
}

export function replyWorkspaceError(response: ServerResponse, error: unknown) {
  if (error instanceof WorkspaceError) {
    reply(response, statusFor[error.code], { error: error.message, code: error.code }, true);
  } else if (error instanceof ApiBodyError) {
    reply(response, error.status, { error: error.message }, true);
  } else {
    reply(response, 500, { error: 'Could not process the workspace request' }, true);
  }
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
