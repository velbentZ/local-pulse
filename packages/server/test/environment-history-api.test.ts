import { createServer } from 'node:http';
import { readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { start, stop } from './http-fixture.js';
import { requestDoc, tempWorkspace } from './workspace-fixture.js';

async function client(workspaceRoot: string) {
  const server = createApp({ workspaceRoot });
  const origin = await start(server);
  const session = await fetch(origin + '/api/session', { headers: { 'X-LocalPulse-Bootstrap': '1' } });
  const { token } = await session.json();
  const call = (path: string, method = 'GET', body?: object) => fetch(origin + path, {
    method, headers: { 'X-LocalPulse-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { server, origin, call };
}

test('environment CRUD uses the token, exposes references only, and sends with literal local secrets', async () => {
  const root = await tempWorkspace();
  const { origin, call } = await client(root);
  const key = 'fixture-secret-{{not-a-template}}';
  const body = 'fixture-request-body';
  const query = 'fixture-query-value';
  const secretFile = join(root, 'secrets.local.yaml');
  await writeFile(secretFile, 'dev-token: "' + key + '"\n');
  const upstream = await start(createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    response.writeHead(418, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ url: request.url, token: request.headers.authorization, body: Buffer.concat(chunks).toString() }));
  }));

  const env = { version: 1, name: 'Development', variables: {
    base: upstream, endpoint: '{{base}}/verify', token: { secret: 'dev-token' },
    unused: { secret: 'not-configured' },
  } };
  const path = '/api/environments/dev';
  expect((await fetch(origin + '/api/environments')).status).toBe(401);
  expect((await fetch(origin + '/api/history')).status).toBe(401);
  expect((await call('/api/secrets')).status).toBe(404);
  expect((await call(path, 'POST', env)).status).toBe(201);
  const stored = await (await call(path)).text();
  expect(JSON.parse(stored)).toEqual(env);
  expect(stored).not.toContain(key);
  expect(await (await call('/api/environments')).json()).toEqual({ environments: [{ path: 'dev', name: 'Development' }] });
  expect((await call(path, 'PUT', { ...env, name: 'Local' })).status).toBe(200);
  expect((await call(path, 'PATCH', { path: 'local' })).status).toBe(200);
  expect((await call(path)).status).toBe(404);

  const request = {
    ...requestDoc, method: 'POST', url: '{{endpoint}}?source=' + query,
    auth: { kind: 'bearer', token: '{{token}}' },
    body: { kind: 'json', text: JSON.stringify({ text: body }) },
  };
  const result = await (await call('/api/send', 'POST', { request, environment: 'local' })).json();
  expect(result.status).toBe(418);
  expect(JSON.parse(result.body)).toEqual({
    url: '/verify?source=' + query + '&tag=first', token: 'Bearer ' + key, body: JSON.stringify({ text: body }),
  });
  for (const text of [await (await call('/api/history')).text(), await readFile(join(root, 'history.local.yaml'), 'utf8')]) {
    for (const forbidden of [key, body, query, 'source', 'dev-token', 'Authorization', upstream]) {
      expect(text).not.toContain(forbidden);
    }
  }
  await writeFile(secretFile, 'different-token: another-secret\n');
  const missing = await call('/api/send', 'POST', { request, environment: 'local' });
  expect(missing.status).toBe(400);
  expect(await missing.text()).not.toContain('another-secret');
  const history = await (await call('/api/history')).json();
  expect(history.entries).toHaveLength(1);
  expect(history.entries[0]).toMatchObject({ status: 418, elapsedMs: expect.any(Number), sizeBytes: result.sizeBytes });
  expect((await call('/api/environments/local', 'DELETE')).status).toBe(200);
});

test('history is capped, durable across restart, and never reports a failed send after upstream succeeded', async () => {
  const root = await tempWorkspace();
  const first = await client(root);
  let count = 0;
  const upstream = await start(createServer((_request, response) => {
    response.writeHead(200).end(String(++count));
  }));
  const payload = { request: { ...requestDoc, url: upstream, query: [] } };
  for (let i = 0; i < 101; i++) {
    expect((await first.call('/api/send', 'POST', payload)).status).toBe(200);
  }
  const before = await (await first.call('/api/history')).json();
  expect(before.entries).toHaveLength(100);
  expect(before.entries[0].sizeBytes).toBe(3);
  expect(new Set(before.entries.map((item: { id: string }) => item.id)).size).toBe(100);
  await stop(first.server);
  const restarted = await client(root);
  expect(await (await restarted.call('/api/history')).json()).toEqual(before);

  await writeFile(join(root, 'history.local.yaml'), 'entries: [');
  expect((await restarted.call('/api/history')).status).toBe(400);
  const delivered = await restarted.call('/api/send', 'POST', payload);
  expect(delivered.status).toBe(200);
  expect(await delivered.json()).toMatchObject({ body: '102', historyRecorded: false });
}, 15_000);

test('secret reading refuses symlinks and does not fetch upstream if environment resolution fails', async () => {
  const root = await tempWorkspace();
  const outside = await tempWorkspace();
  const { call } = await client(root);
  await writeFile(join(outside, 'vault.yaml'), 'vault-key: fixture-outside\n');
  await symlink(join(outside, 'vault.yaml'), join(root, 'secrets.local.yaml'));
  const env = { version: 1, name: 'Development', variables: { token: { secret: 'vault-key' } } };
  expect((await call('/api/environments/local', 'POST', env)).status).toBe(201);
  expect((await call('/api/environments/local')).status).toBe(200);
  expect((await call('/api/environments/%2e%2elocal')).status).toBe(400);
  let fetched = false;
  const upstream = await start(createServer((_request, response) => { fetched = true; response.end(); }));
  const request = { ...requestDoc, url: upstream, auth: { kind: 'bearer', token: '{{token}}' } };
  const refused = await call('/api/send', 'POST', { request, environment: 'local' });
  expect(refused.status).toBe(400);
  expect(await refused.text()).not.toContain('fixture-outside');
  expect(fetched).toBe(false);
});
