import { request } from 'node:http';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { start } from './http-fixture.js';
import { tempWorkspace } from './workspace-fixture.js';

test('serves the app and assets on the same origin as the guarded API', async () => {
  const webRoot = await tempWorkspace();
  await mkdir(join(webRoot, 'assets'));
  const html = '<script type="module" src="/assets/index-build.js"></script>';
  await writeFile(join(webRoot, 'index.html'), html);
  await writeFile(join(webRoot, 'assets/index-build.js'), 'export {};');
  const base = await start(createApp({ webRoot, workspaceRoot: await tempWorkspace() }));

  const entry = await fetch(base);
  expect(entry.status).toBe(200);
  expect(entry.headers.get('content-type')).toMatch(/^text\/html/);
  expect(await entry.text()).toBe(html);
  const asset = await fetch(base + '/assets/index-build.js');
  expect(asset.headers.get('content-type')).toMatch(/^text\/javascript/);
  expect(asset.headers.get('x-content-type-options')).toBe('nosniff');
  expect(await asset.text()).toBe('export {};');
  const head = await fetch(base, { method: 'HEAD' });
  expect(head.status).toBe(200);
  expect(head.headers.get('content-length')).toBe(String(Buffer.byteLength(html)));
  expect(await head.text()).toBe('');

  expect((await fetch(base, { headers: { origin: 'https://other.example' } })).status).toBe(403);
  const hostStatus = await new Promise<number | undefined>((resolve, reject) => {
    request(base, { headers: { host: '127.0.0.1:5173' } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject).end();
  });
  expect(hostStatus).toBe(403);
  expect((await fetch(base + '/api/session')).status).toBe(403);
  expect((await fetch(base + '/api/collections')).status).toBe(401);
  const session = await fetch(base + '/api/session', {
    headers: { origin: base, 'x-localpulse-bootstrap': '1' },
  });
  expect(session.status).toBe(200);
  const { token } = await session.json();
  const collections = await fetch(base + '/api/collections', {
    headers: { origin: base, 'x-localpulse-token': token },
  });
  expect(collections.status).toBe(200);
  expect(await collections.json()).toEqual({ collections: [] });
});

test('leaves unknown API paths, unlisted files, and missing assets as 404s', async () => {
  const webRoot = await tempWorkspace();
  await mkdir(join(webRoot, 'assets'));
  await mkdir(join(webRoot, 'api'));
  await writeFile(join(webRoot, 'index.html'), '<main>entry</main>');
  await writeFile(join(webRoot, 'api/unlisted.js'), 'private');
  await writeFile(join(webRoot, 'assets/debug.js.map'), 'private');
  await symlink(join(webRoot, 'index.html'), join(webRoot, 'assets/linked.js'));
  const base = await start(createApp({ webRoot }));
  for (const path of ['/api/unlisted.js', '/assets/missing.js', '/assets/debug.js.map',
    '/assets/linked.js', '/index.html', '/assets/%2findex.html']) {
    const response = await fetch(base + path);
    expect(response.status, path).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
  }
  expect((await fetch(base, { method: 'POST' })).status).toBe(404);
  const dev = await start(createApp({ developmentHost: '127.0.0.1:5173' }));
  expect((await fetch(dev)).status).toBe(404);
});
