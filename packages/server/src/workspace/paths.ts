export type WorkspaceErrorCode = 'invalid_path' | 'invalid_document' | 'not_found' | 'conflict';

const messages: Record<WorkspaceErrorCode, string> = {
  invalid_path: 'Invalid workspace path',
  invalid_document: 'Invalid workspace document',
  not_found: 'Workspace item not found',
  conflict: 'Workspace path already exists or contains files',
};

export class WorkspaceError extends Error {
  constructor(readonly code: WorkspaceErrorCode) {
    super(messages[code]);
  }
}

export function hasFsCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof Error && 'code' in error && codes.includes(String(error.code));
}

export function isWorkspaceId(id: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,79}$/.test(id) && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(id);
}

export function workspaceId(id: string): string {
  if (!isWorkspaceId(id)) throw new WorkspaceError('invalid_path');
  return id;
}

export function groupPath(path: string): string[] {
  return splitPath(path, 11);
}

function splitPath(path: string, limit: number): string[] {
  const parts = path.split('/');
  if (path.length > 512 || parts.length > limit || parts.some((part) => !isWorkspaceId(part))) {
    throw new WorkspaceError('invalid_path');
  }
  return parts;
}

export function requestPath(path: string): string[] {
  const parts = splitPath(path, 12);
  if (parts.length === 1 && parts[0] === 'collection') throw new WorkspaceError('invalid_path');
  return parts;
}
