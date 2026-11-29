import { readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { environmentSchema, type TemplateVariables } from '@localpulse/shared';
import {
  directory, encodeYaml, moveEntry, readYaml, requireFile, validateDocument, workspaceRoot,
  WorkspaceQueue, writeYaml, type DocumentSchema,
} from './files.js';
import { isWorkspaceId, workspaceId, WorkspaceError } from './paths.js';

type Entry = { path: string; name: string } | { path: string; invalid: true };

const secretsSchema: DocumentSchema<Map<string, string>> = {
  safeParse(value) {
    const secrets = new Map<string, string>();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { success: false };
    for (const [name, secret] of Object.entries(value)) {
      if (!name.trim() || typeof secret !== 'string') return { success: false };
      secrets.set(name, secret);
    }
    return { success: true, data: secrets };
  },
};

const missing = (error: unknown) => error instanceof WorkspaceError && error.code === 'not_found';

export class EnvironmentStore {
  constructor(private readonly root: string, private readonly queue: WorkspaceQueue) {}

  private async directory(create: boolean) {
    return directory(join(await workspaceRoot(this.root, create), 'environments'), create);
  }

  private async file(id: string, create = false) {
    workspaceId(id);
    return join(await this.directory(create), id + '.yaml');
  }

  list(): Promise<Entry[]> {
    return this.queue.run(async () => {
      let dir;
      try {
        dir = await this.directory(false);
      } catch (error) {
        if (missing(error)) return [];
        throw error;
      }
      const result: Entry[] = [];
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const path = entry.name.slice(0, -5);
        if (!entry.isFile() || !entry.name.endsWith('.yaml') || !isWorkspaceId(path)) continue;
        try {
          const doc = await readYaml(join(dir, entry.name), environmentSchema);
          result.push({ path, name: doc.name });
        } catch (error) {
          if (!(error instanceof WorkspaceError) || missing(error)) throw error;
          result.push({ path, invalid: true });
        }
      }
      return result.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    });
  }

  get(id: string) {
    return this.queue.run(async () => readYaml(await this.file(id), environmentSchema));
  }

  put(id: string, value: unknown, create: boolean) {
    return this.queue.run(async () => {
      const doc = validateDocument(environmentSchema, value);
      const variables = Object.fromEntries(Object.entries(doc.variables)
        .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
      const yaml = encodeYaml({ ...doc, variables });
      await writeYaml(await this.file(id, create), yaml, create);
      return doc;
    });
  }

  move(id: string, target: string) {
    return this.queue.run(async () => {
      const source = await this.file(id);
      await requireFile(source);
      await moveEntry(source, await this.file(target));
    });
  }

  delete(id: string) {
    return this.queue.run(async () => {
      const source = await this.file(id);
      await requireFile(source);
      await unlink(source);
    });
  }

  resolve(id: string): Promise<TemplateVariables> {
    return this.queue.run(async () => {
      const doc = await readYaml(await this.file(id), environmentSchema);
      const entries = Object.entries(doc.variables);
      let secrets = new Map<string, string>();
      if (entries.some(([, value]) => typeof value !== 'string')) {
        const file = join(await workspaceRoot(this.root, false), 'secrets.local.yaml');
        try {
          secrets = await readYaml(file, secretsSchema);
        } catch (error) {
          if (!missing(error)) throw error;
        }
      }
      const variables: Record<string, string | { literal: string }> = Object.create(null);
      for (const [name, value] of entries) {
        if (typeof value === 'string') variables[name] = value;
        else {
          const secret = secrets.get(value.secret);
          if (secret !== undefined) variables[name] = { literal: secret };
        }
      }
      return variables;
    });
  }
}
