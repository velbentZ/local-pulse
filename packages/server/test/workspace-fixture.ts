import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import type { CollectionDocument, RequestDocument } from '@localpulse/shared';

const roots: string[] = [];

export async function tempWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'localpulse-store-'));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

export const collectionDoc: CollectionDocument = { version: 1, name: 'Example' };
export const requestDoc: RequestDocument = {
  version: 1, name: 'Status', method: 'GET', url: '{{base}}/status',
  query: [{ key: 'tag', value: 'first', enabled: true }, { key: 'tag', value: 'second', enabled: false }],
  headers: [], auth: { kind: 'none' }, body: { kind: 'none' },
};
