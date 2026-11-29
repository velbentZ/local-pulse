import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, rename, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parse, stringify } from 'yaml';
import { hasFsCode, WorkspaceError } from './paths.js';

const maxDocumentBytes = 2 * 1024 * 1024;

export interface DocumentSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

export function validateDocument<T>(schema: DocumentSchema<T>, value: unknown): T {
  const checked = schema.safeParse(value);
  if (!checked.success) throw new WorkspaceError('invalid_document');
  return checked.data;
}

export async function inspect(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (hasFsCode(error, 'ENOENT')) return undefined;
    throw error;
  }
}

export async function requireFile(path: string) {
  const entry = await inspect(path);
  if (!entry) throw new WorkspaceError('not_found');
  if (!entry.isFile() || entry.nlink !== 1) throw new WorkspaceError('invalid_path');
}

export async function requireAbsent(path: string) {
  const entry = await inspect(path);
  if (entry?.isSymbolicLink()) throw new WorkspaceError('invalid_path');
  if (entry) throw new WorkspaceError('conflict');
}

export async function moveEntry(source: string, destination: string) {
  await requireAbsent(destination);
  try {
    await rename(source, destination);
  } catch (error) {
    if (hasFsCode(error, 'EEXIST', 'ENOTEMPTY')) throw new WorkspaceError('conflict');
    throw error;
  }
}

export async function directory(path: string, create: boolean) {
  let entry = await inspect(path);
  if (!entry && create) {
    try {
      await mkdir(path, { mode: 0o700 });
    } catch (error) {
      if (!hasFsCode(error, 'EEXIST')) throw error;
    }
    entry = await inspect(path);
  }
  if (!entry) throw new WorkspaceError('not_found');
  if (!entry.isDirectory()) throw new WorkspaceError('invalid_path');
  return path;
}

export async function workspaceRoot(root: string, create: boolean) {
  // The configured path is trusted. Canonicalize its ancestors (e.g. macOS
  // /var) after checking the workspace root itself is a real directory.
  return realpath(await directory(resolve(root), create));
}

export async function readYaml<T>(path: string, schema: DocumentSchema<T>): Promise<T> {
  await requireFile(path);
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (hasFsCode(error, 'ELOOP')) throw new WorkspaceError('invalid_path');
    if (hasFsCode(error, 'ENOENT')) throw new WorkspaceError('not_found');
    throw error;
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1) throw new WorkspaceError('invalid_path');
    if (stat.size > maxDocumentBytes) throw new WorkspaceError('invalid_document');
    const bytes = Buffer.alloc(stat.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await handle.read(bytes, length, bytes.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length !== stat.size) throw new WorkspaceError('invalid_document');
    try {
      const yaml = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length));
      return validateDocument(schema, parse(yaml, { maxAliasCount: 0, logLevel: 'error' }));
    } catch {
      throw new WorkspaceError('invalid_document');
    }
  } finally {
    await handle.close();
  }
}

export function encodeYaml(document: object) {
  const yaml = stringify(document, { lineWidth: 0, aliasDuplicateObjects: false });
  if (Buffer.byteLength(yaml) > maxDocumentBytes) throw new WorkspaceError('invalid_document');
  return yaml;
}

export async function writeYaml(path: string, yaml: string, create: boolean) {
  const temp = join(dirname(path), '.localpulse-' + randomUUID() + '.tmp');
  const handle = await open(temp, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(yaml, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (create) await requireAbsent(path);
    else await requireFile(path);
    await rename(temp, path);
  } catch (error) {
    if (hasFsCode(error, 'EEXIST')) throw new WorkspaceError('conflict');
    throw error;
  } finally {
    await unlink(temp).catch((error) => { if (!hasFsCode(error, 'ENOENT')) throw error; });
  }
}

// Keep the API's multi-step operations ordered within one workspace instance.
export class WorkspaceQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => {});
    return next;
  }
}
