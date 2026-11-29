import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';

test('exposes health and preserves an HTTP 404 for unknown routes', async () => {
  const app = createApp();
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');

  try {
    const { port } = app.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    const health = await fetch(`${base}/api/health`);
    expect(health.status).toBe(200);
    expect(health.headers.get('content-type')).toContain('application/json');
    expect(await health.json()).toEqual({ status: 'ok' });

    const missing = await fetch(`${base}/api/missing`);
    expect(missing.status).toBe(404);
    await missing.body?.cancel();
  } finally {
    await new Promise<void>((resolve, reject) =>
      app.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
