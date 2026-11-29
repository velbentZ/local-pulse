import type { IncomingMessage, ServerResponse } from 'node:http';
import { ApiBodyError, readJson, reply } from './api-response.js';
import { singleHeader } from './local-access.js';
import { WorkspaceError } from './workspace/paths.js';

const statusFor = { invalid_document: 400, invalid_path: 400, not_found: 404, conflict: 409 } as const;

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
