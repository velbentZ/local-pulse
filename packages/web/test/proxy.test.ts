import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createServer as createVite, loadConfigFromFile } from 'vite';
import type { ProxyOptions, ViteDevServer } from 'vite';
import { expect, test } from 'vitest';
import { createApp } from '../../server/src/app.js';

async function listen(server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
}

async function close(server: Server) {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

test('the Vite proxy preserves the original Host and does not expose the API across origins', async () => {
  let vite: ViteDevServer | undefined;
  const web = createServer((req, res) => vite!.middlewares(req, res));
  const base = await listen(web);
  const backend = createApp({ developmentHost: new URL(base).host });
  try {
    const api = await listen(backend);
    const root = fileURLToPath(new URL('..', import.meta.url));
    const configFile = fileURLToPath(new URL('../vite.config.ts', import.meta.url));
    const loaded = await loadConfigFromFile({ command: 'serve', mode: 'development' }, configFile, root);
    const config = loaded!.config;
    const proxy = config.server?.proxy?.['/api'];
    // Keep the real settings while selecting a free upstream port for the test.
    const isolatedProxy: string | ProxyOptions = typeof proxy === 'string' ? api : { ...proxy, target: api };
    vite = await createVite({
      ...config, root, configFile: false, logLevel: 'silent',
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { ...config.server, middlewareMode: true, hmr: false, proxy: { '/api': isolatedProxy } },
    });
    const headers = { 'x-localpulse-bootstrap': '1' };
    const allowed = await fetch(base + '/api/session', { headers: { ...headers, origin: base } });
    const denied = await fetch(base + '/api/session', { headers: { ...headers, origin: api } });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('cache-control')).toBe('no-store');
    expect(denied.status).toBe(403);
    expect(denied.headers.has('access-control-allow-origin')).toBe(false);
    await Promise.all([allowed.body?.cancel(), denied.body?.cancel()]);
  } finally {
    await Promise.all([close(web), close(backend), vite?.close()]);
  }
});
