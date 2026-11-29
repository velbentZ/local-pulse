import { expect, test } from 'vitest';
import { WorkspaceQueue } from '../src/workspace/files.js';
import { HistoryStore } from '../src/workspace/history.js';
import { tempWorkspace } from './workspace-fixture.js';

test('an invalid response metric leaves the previous durable history readable', async () => {
  const root = await tempWorkspace();
  const history = new HistoryStore(root, new WorkspaceQueue());
  expect(await history.list()).toEqual({ entries: [] });
  await history.append({ status: 200, elapsedMs: 12.5, sizeBytes: 3 });
  const before = await history.list();
  await expect(history.append({ status: 99, elapsedMs: 8.5, sizeBytes: 0 }))
    .rejects.toMatchObject({ code: 'invalid_document' });
  const reopened = new HistoryStore(root, new WorkspaceQueue());
  expect(await reopened.list()).toEqual(before);
  await reopened.append({ status: 204, elapsedMs: 9, sizeBytes: 0 });
  expect((await reopened.list()).entries.map((entry) => entry.status)).toEqual([204, 200]);
});
