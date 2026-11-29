import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rmdir, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { collectionSchema, requestSchema, type CollectionDocument } from '@localpulse/shared';
import {
  directory, encodeYaml, inspect, moveEntry, readYaml, requireAbsent, requireFile, validateDocument, workspaceRoot,
  WorkspaceQueue, writeYaml,
} from './files.js';
import { groupPath, hasFsCode, isWorkspaceId, requestPath, workspaceId, WorkspaceError } from './paths.js';

const metadata = 'collection.yaml';

interface CollectionTree {
  groups: string[];
  requests: string[];
}

type CollectionEntry = { path: string } & CollectionTree & (
  { document: CollectionDocument } | { invalid: true }
);

async function collectionTree(dir: string, tree: CollectionTree, prefix = '', depth = 0) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory() && isWorkspaceId(entry.name) && depth < 11 && path.length <= 512) {
      tree.groups.push(path);
      await collectionTree(join(dir, entry.name), tree, path + '/', depth + 1);
    } else if (entry.isFile() && entry.name.endsWith('.yaml') && (prefix || entry.name !== metadata)) {
      const id = entry.name.slice(0, -5);
      if (isWorkspaceId(id) && prefix.length + id.length <= 512) tree.requests.push(prefix + id);
    }
  }
}

async function groupDirectory(dir: string, parts: string[], create: boolean) {
  let result = dir;
  for (const part of parts) result = await directory(join(result, part), create);
  return result;
}

export class WorkspaceStore {
  constructor(readonly root: string, private readonly queue = new WorkspaceQueue()) {}

  private async base(create = false) {
    return directory(join(await workspaceRoot(this.root, create), 'collections'), create);
  }

  private async collection(id: string) {
    workspaceId(id);
    const dir = await directory(join(await this.base(), id), false);
    await requireFile(join(dir, metadata));
    return dir;
  }

  private async request(dir: string, parts: string[], create = false) {
    const parent = await groupDirectory(dir, parts.slice(0, -1), create);
    return join(parent, parts.at(-1) + '.yaml');
  }

  listCollections(): Promise<CollectionEntry[]> {
    return this.queue.run(async () => {
      let base;
      try {
        base = await this.base();
      } catch (error) {
        if (error instanceof WorkspaceError && error.code === 'not_found') return [];
        throw error;
      }
      const entries: CollectionEntry[] = [];
      for (const item of await readdir(base, { withFileTypes: true })) {
        if (!item.isDirectory() || !isWorkspaceId(item.name)) continue;
        const dir = join(base, item.name);
        const file = join(dir, metadata);
        if (!(await inspect(file))) continue;
        const tree: CollectionTree = { groups: [], requests: [] };
        await collectionTree(dir, tree);
        const entry = { path: item.name, groups: tree.groups.sort(), requests: tree.requests.sort() };
        try {
          entries.push({ ...entry, document: await readYaml(file, collectionSchema) });
        } catch (error) {
          if (!(error instanceof WorkspaceError) || error.code === 'not_found') throw error;
          entries.push({ ...entry, invalid: true });
        }
      }
      return entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    });
  }

  getCollection(id: string) {
    return this.queue.run(async () => readYaml(join(await this.collection(id), metadata), collectionSchema));
  }

  createCollection(id: string, value: unknown) {
    return this.queue.run(async () => {
      const document = validateDocument(collectionSchema, value);
      const yaml = encodeYaml(document);
      workspaceId(id);
      const dir = join(await this.base(true), id);
      await requireAbsent(dir);
      try {
        await mkdir(dir, { mode: 0o700 });
      } catch (error) {
        if (hasFsCode(error, 'EEXIST')) throw new WorkspaceError('conflict');
        throw error;
      }
      try {
        await writeYaml(join(dir, metadata), yaml, true);
      } catch (error) {
        await rmdir(dir).catch(() => {});
        throw error;
      }
      return document;
    });
  }

  replaceCollection(id: string, value: unknown) {
    return this.queue.run(async () => {
      const document = validateDocument(collectionSchema, value);
      await writeYaml(join(await this.collection(id), metadata), encodeYaml(document), false);
      return document;
    });
  }

  moveCollection(id: string, target: string) {
    return this.queue.run(async () => {
      workspaceId(target);
      const source = await this.collection(id);
      const destination = join(dirname(source), target);
      await moveEntry(source, destination);
    });
  }

  deleteCollection(id: string) {
    return this.queue.run(async () => {
      const dir = await this.collection(id);
      if ((await readdir(dir)).some((name) => name !== metadata)) throw new WorkspaceError('conflict');
      const removed = join(dirname(dir), '.localpulse-removed-' + randomUUID());
      await moveEntry(dir, removed);
      // Once the live path is gone, any failed cleanup leaves an ignored
      // tombstone rather than a partially deleted collection.
      await unlink(join(removed, metadata)).then(() => rmdir(removed)).catch(() => {});
    });
  }

  createGroup(id: string, path: string) {
    return this.queue.run(async () => {
      const parts = groupPath(path);
      const dir = await this.collection(id);
      const target = join(await groupDirectory(dir, parts.slice(0, -1), true), parts.at(-1)!);
      await requireAbsent(target);
      try {
        await mkdir(target, { mode: 0o700 });
      } catch (error) {
        if (hasFsCode(error, 'EEXIST')) throw new WorkspaceError('conflict');
        throw error;
      }
    });
  }

  moveGroup(id: string, path: string, target: string) {
    return this.queue.run(async () => {
      const parts = groupPath(path);
      const targetParts = groupPath(target);
      if (target.startsWith(path + '/')) throw new WorkspaceError('invalid_path');
      const dir = await this.collection(id);
      const source = await groupDirectory(dir, parts, false);
      const tree: CollectionTree = { groups: [], requests: [] };
      await collectionTree(source, tree, path + '/', parts.length);
      for (const child of tree.groups) groupPath(target + child.slice(path.length));
      for (const child of tree.requests) requestPath(target + child.slice(path.length));
      const parent = await groupDirectory(dir, targetParts.slice(0, -1), true);
      await moveEntry(source, join(parent, targetParts.at(-1)!));
    });
  }

  deleteGroup(id: string, path: string) {
    return this.queue.run(async () => {
      const parts = groupPath(path);
      const dir = await groupDirectory(await this.collection(id), parts, false);
      try {
        await rmdir(dir);
      } catch (error) {
        if (hasFsCode(error, 'ENOTEMPTY', 'EEXIST')) throw new WorkspaceError('conflict');
        throw error;
      }
    });
  }

  getRequest(id: string, path: string) {
    return this.queue.run(async () => {
      const parts = requestPath(path);
      return readYaml(await this.request(await this.collection(id), parts), requestSchema);
    });
  }

  private putRequest(id: string, path: string, value: unknown, create: boolean) {
    return this.queue.run(async () => {
      const parts = requestPath(path);
      const document = validateDocument(requestSchema, value);
      const yaml = encodeYaml(document);
      await writeYaml(await this.request(await this.collection(id), parts, create), yaml, create);
      return document;
    });
  }

  createRequest(id: string, path: string, value: unknown) {
    return this.putRequest(id, path, value, true);
  }

  replaceRequest(id: string, path: string, value: unknown) {
    return this.putRequest(id, path, value, false);
  }

  moveRequest(id: string, path: string, target: string) {
    return this.queue.run(async () => {
      const sourceParts = requestPath(path);
      const targetParts = requestPath(target);
      const dir = await this.collection(id);
      const source = await this.request(dir, sourceParts);
      await requireFile(source);
      const destination = await this.request(dir, targetParts, true);
      await moveEntry(source, destination);
    });
  }

  deleteRequest(id: string, path: string) {
    return this.queue.run(async () => {
      const parts = requestPath(path);
      const dir = await this.collection(id);
      const file = await this.request(dir, parts);
      await requireFile(file);
      await unlink(file);
    });
  }
}
