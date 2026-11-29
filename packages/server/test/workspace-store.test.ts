import { lstat, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { WorkspaceStore } from '../src/workspace/store.js';
import { collectionDoc, requestDoc, tempWorkspace } from './workspace-fixture.js';

test('persists stable YAML, keeps request row order, and moves nested requests and collections', async () => {
  const root = await tempWorkspace();
  const store = new WorkspaceStore(root);
  expect(await store.listCollections()).toEqual([]);
  await store.createCollection('example', collectionDoc);
  await store.createRequest('example', 'health/internal/status', requestDoc);
  const group = join(root, 'collections/example/health/internal');
  const file = join(group, 'status.yaml');
  const original = await readFile(file, 'utf8');
  const before = await lstat(file);
  const { name, version, ...rest } = requestDoc;
  await store.replaceRequest('example', 'health/internal/status', { ...rest, name, version });
  expect(await readFile(file, 'utf8')).toBe(original);
  expect((await lstat(file)).ino).not.toBe(before.ino);
  expect(await readdir(group)).toEqual(['status.yaml']);
  await store.replaceCollection('example', { ...collectionDoc, description: 'Edited' });
  await store.moveRequest('example', 'health/internal/status', 'monitoring/ping');
  await store.moveCollection('example', 'renamed');
  const reopened = new WorkspaceStore(root);
  expect(await reopened.listCollections()).toEqual([
    { path: 'renamed', document: { ...collectionDoc, description: 'Edited' }, requests: ['monitoring/ping'], groups: ['health', 'health/internal', 'monitoring'] },
  ]);
  expect(await reopened.getRequest('renamed', 'monitoring/ping')).toEqual(requestDoc);
  await expect(reopened.getRequest('renamed', 'health/internal/status')).rejects.toMatchObject({ code: 'not_found' });
  await expect(reopened.deleteCollection('renamed')).rejects.toMatchObject({ code: 'conflict' });
  await reopened.deleteRequest('renamed', 'monitoring/ping');
  await reopened.deleteGroup('renamed', 'monitoring');
  await reopened.deleteGroup('renamed', 'health/internal');
  await reopened.deleteGroup('renamed', 'health');
  await reopened.deleteCollection('renamed');
  expect(await reopened.listCollections()).toEqual([]);
});

test('concurrent creates and moves never clobber a destination', async () => {
  const store = new WorkspaceStore(await tempWorkspace());
  await store.createCollection('alpha', collectionDoc);
  await store.createCollection('beta', collectionDoc);
  await expect(store.moveCollection('alpha', 'beta')).rejects.toMatchObject({ code: 'conflict' });
  const created = await Promise.allSettled([
    store.createRequest('alpha', 'status', requestDoc),
    store.createRequest('alpha', 'status', { ...requestDoc, name: 'Duplicate' }),
  ]);
  expect(created).toMatchObject([{ status: 'fulfilled' }, { status: 'rejected', reason: { code: 'conflict' } }]);
  await store.createRequest('alpha', 'target', { ...requestDoc, name: 'Target' });
  await expect(store.moveRequest('alpha', 'status', 'target')).rejects.toMatchObject({ code: 'conflict' });
  expect(await store.getRequest('alpha', 'status')).toEqual(requestDoc);
  expect((await store.getRequest('alpha', 'target')).name).toBe('Target');
});

test.each(['../other', '/absolute', 'one/../two', 'one\\two', '.hidden', 'foo//bar', 'aux', 'a%2fb'])(
  'rejects unsafe relative request path %s',
  async (path) => {
    const store = new WorkspaceStore(await tempWorkspace());
    await expect(store.createRequest('example', path, requestDoc)).rejects.toMatchObject({ code: 'invalid_path' });
  },
);

test('does not follow symlinks in the workspace root, collection base, groups, or leaf files', async () => {
  const root = await tempWorkspace();
  const out = await tempWorkspace();
  await writeFile(join(out, 'vault.yaml'), 'outside');
  await symlink(out, join(root, 'link'), 'dir');
  await expect(new WorkspaceStore(join(root, 'link')).listCollections()).rejects.toMatchObject({ code: 'invalid_path' });
  const store = new WorkspaceStore(root);
  await symlink(out, join(root, 'collections'), 'dir');
  await expect(store.createCollection('example', collectionDoc)).rejects.toMatchObject({ code: 'invalid_path' });
  const safeRoot = await tempWorkspace();
  const safe = new WorkspaceStore(safeRoot);
  await safe.createCollection('example', collectionDoc);
  const collection = join(safeRoot, 'collections/example');
  await symlink(out, join(collection, 'group'), 'dir');
  await symlink(join(out, 'vault.yaml'), join(collection, 'vault.yaml'));
  await expect(safe.getRequest('example', 'group/vault')).rejects.toMatchObject({ code: 'invalid_path' });
  await expect(safe.replaceRequest('example', 'vault', requestDoc)).rejects.toMatchObject({ code: 'invalid_path' });
  await expect(safe.deleteRequest('example', 'vault')).rejects.toMatchObject({ code: 'invalid_path' });
  expect((await safe.listCollections())[0]?.requests).toEqual([]);
  expect(await readFile(join(out, 'vault.yaml'), 'utf8')).toBe('outside');
});

test('isolates invalid metadata and rejects corrupt, duplicated, aliased, and oversized YAML', async () => {
  const root = await tempWorkspace();
  const store = new WorkspaceStore(root);
  await store.createCollection('example', collectionDoc);
  await store.createCollection('intact', collectionDoc);
  const dir = join(root, 'collections/example');
  for (const input of ['name: [', 'version: 1\nversion: 1\nname: Test\n', 'version: 1\nname: &n Test\ndescription: *n\n',
    'version: 1\nname: Test\n---\nversion: 1\nname: Second', 'x'.repeat(2 * 1024 * 1024 + 1)]) {
    await writeFile(join(dir, 'collection.yaml'), input);
    await expect(store.getCollection('example')).rejects.toMatchObject({ code: 'invalid_document' });
    expect(await store.listCollections()).toMatchObject([{ path: 'example', invalid: true }, { path: 'intact' }]);
  }
  await mkdir(join(dir, 'unmanaged'));
  await writeFile(join(dir, 'unmanaged/notes.txt'), 'local notes');
  await store.replaceCollection('example', collectionDoc);
  await expect(store.deleteCollection('example')).rejects.toMatchObject({ code: 'conflict' });
  expect(await store.getCollection('example')).toEqual(collectionDoc);
});


test('creates and renames whole groups without losing requests or overwriting other groups', async () => {
  const store = new WorkspaceStore(await tempWorkspace());
  await store.createCollection('example', collectionDoc);
  await store.createGroup('example', 'empty');
  await store.createRequest('example', 'old/nested/status', requestDoc);
  await expect(store.moveGroup('example', 'old', 'old/child')).rejects.toMatchObject({ code: 'invalid_path' });
  await expect(store.moveGroup('example', 'old', 'empty')).rejects.toMatchObject({ code: 'conflict' });
  await store.moveGroup('example', 'old', 'new');
  expect(await store.getRequest('example', 'new/nested/status')).toEqual(requestDoc);
  expect(await store.listCollections()).toMatchObject([{
    groups: ['empty', 'new', 'new/nested'],
    requests: ['new/nested/status'],
  }]);
  await expect(store.deleteGroup('example', 'new')).rejects.toMatchObject({ code: 'conflict' });
  await store.deleteGroup('example', 'empty');
  expect((await store.listCollections())[0]?.groups).toEqual(['new', 'new/nested']);
});

test('an oversized YAML representation leaves no new directory groups', async () => {
  const store = new WorkspaceStore(await tempWorkspace());
  await store.createCollection('example', collectionDoc);
  const rows = Array.from({ length: 49_000 }, () => ({ key: '', value: '', enabled: true }));
  await expect(store.createRequest('example', 'new/group/status', { ...requestDoc, query: rows }))
    .rejects.toMatchObject({ code: 'invalid_document' });
  expect((await store.listCollections())[0]?.groups).toEqual([]);
  await store.deleteCollection('example');
});
