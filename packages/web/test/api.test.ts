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

test('saves and sends an edited draft against a real loopback API', async () => {
  const workspaceRoot = await mkdtemp(join(tmpdir(), 'localpulse-web-'));
  const { createServer } = await import('node:http');
  const upstream = createServer((req, res) => {
    res.statusCode = 202;
    res.end(req.method + ' ' + req.url + ' ' + req.headers['x-test-value']);
  });
  const server = createApp({ workspaceRoot });
  for (const instance of [upstream, server]) {
    instance.listen(0, '127.0.0.1');
    await once(instance, 'listening');
  }
  const origin = (instance: typeof server) => 'http://127.0.0.1:' + (instance.address() as AddressInfo).port;
  const api = createApi((path, init) => fetch(origin(server) + path, init));
  const location = { collection: 'demo', path: 'nested/check' };
  const signal = new AbortController().signal;
  try {
    await api.createCollection('demo', { version: 1, name: 'Demo' });
    const { newDraft } = await import('../src/draft');
    const original = { ...newDraft(), name: 'Probe', url: origin(upstream) + '/check' };
    await api.saveRequest(location, original, true);
    const edited = { ...original, method: 'POST', query: [
      { key: 'q', value: 'one', enabled: true }, { key: 'q', value: 'two', enabled: true },
    ], headers: [{ key: 'X-Test-Value', value: 'edited', enabled: true }] };
    await api.saveRequest(location, edited, false);
    const saved = await api.request(location, signal);
    expect(saved).toEqual(edited);
    const response = await api.send({ request: saved });
    expect(response).toMatchObject({ status: 202, body: 'POST /check?q=one&q=two edited' });
    const history = await api.history(signal);
    expect(history.entries).toMatchObject([{ status: 202, sizeBytes: response.sizeBytes }]);
  } finally {
    await Promise.all([upstream, server].map(instance => new Promise<void>(resolve => {
      instance.close(() => resolve());
      instance.closeAllConnections();
    })));
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});
