import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createApp } from '../../server/src/app.js';
import { createApi } from '../src/api';

test('reads a real temporary workspace through a single bootstrapped API session', async () => {
  const workspaceRoot = await mkdtemp(join(tmpdir(), 'localpulse-web-'));
  const server = createApp({ workspaceRoot });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const signal = new AbortController().signal;
  try {
    const bootstrap = await fetch(base + '/api/session', { headers: { 'X-LocalPulse-Bootstrap': '1' } });
    const { token } = await bootstrap.json();
    const location = { collection: 'demo', path: 'tools/inspect' };
    const request = { version: 1, name: 'Inspect', method: 'GET', url: 'https://example.test',
      query: [], headers: [], auth: { kind: 'none' }, body: { kind: 'none' } };
    for (const [route, body] of [
      ['/api/collections/demo', { version: 1, name: 'Demo' }],
      ['/api/collections/demo/requests/tools/inspect', request],
      ['/api/environments/dev', { version: 1, name: 'Development', variables: {} }],
    ] as const) {
      const res = await fetch(base + route, { method: 'POST',
        headers: { 'X-LocalPulse-Token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body) });
      expect(res.status, await res.text()).toBe(201);
    }
    let sessions = 0;
    const api = createApi((path, init) => {
      if (path === '/api/session') sessions++;
      expect(path).toMatch(/^\/api\//);
      return fetch(base + path, init);
    });
    const [collections, environments, history, document] = await Promise.all([
      api.collections(signal), api.environments(signal), api.history(signal), api.request(location, signal),
    ]);
    expect(sessions).toBe(1);
    expect(collections.collections).toMatchObject([{ path: 'demo', groups: ['tools'], requests: ['tools/inspect'] }]);
    expect(environments.environments).toEqual([{ path: 'dev', name: 'Development' }]);
    expect(history.entries).toEqual([]);
    expect(document).toEqual(request);
  } finally {
    await new Promise<void>(resolve => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});
