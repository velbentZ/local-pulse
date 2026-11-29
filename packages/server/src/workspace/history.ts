import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { historySchema, maxHistoryEntries, type HttpRunResult, type RequestHistory } from '@localpulse/shared';
import {
  encodeYaml, inspect, readYaml, validateDocument, workspaceRoot, WorkspaceQueue, writeYaml,
} from './files.js';
import { WorkspaceError } from './paths.js';

const filename = 'history.local.yaml';

export class HistoryStore {
  constructor(private readonly root: string, private readonly queue: WorkspaceQueue) {}

  list(): Promise<RequestHistory> {
    return this.queue.run(async () => {
      try {
        return await readYaml(join(await workspaceRoot(this.root, false), filename), historySchema);
      } catch (error) {
        if (error instanceof WorkspaceError && error.code === 'not_found') return { entries: [] };
        throw error;
      }
    });
  }

  append({ status, elapsedMs, sizeBytes }: Pick<HttpRunResult, 'status' | 'elapsedMs' | 'sizeBytes'>) {
    const entry = { id: randomUUID(), at: new Date().toISOString(), status, elapsedMs, sizeBytes };
    return this.queue.run(async () => {
      const file = join(await workspaceRoot(this.root, true), filename);
      const exists = Boolean(await inspect(file));
      const previous = exists ? (await readYaml(file, historySchema)).entries : [];
      const updated = validateDocument(historySchema, { entries: [entry, ...previous.slice(0, maxHistoryEntries - 1)] });
      await writeYaml(file, encodeYaml(updated), !exists);
    });
  }
}
