import { createServer } from 'node:http';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { SendResult } from '@localpulse/shared';
import { createApp } from '../src/app.js';
import { start } from './http-fixture.js';
import { requestDoc, tempWorkspace } from './workspace-fixture.js';

test('only opted-in 4xx/5xx contact the configured provider, with an allowlisted payload', async () => {
  const root = await tempWorkspace();
  const fixtureSecret = 'private-local-credential';
  await writeFile(join(root, 'secrets.local.yaml'), 'auth: ' + fixtureSecret + '\n');
  const seen: { path: string | undefined; authorization: string | undefined; body: string }[] = [];
  let providerMode = 'ok';
  let upstreamStatus = 422;
  const upstream = await start(createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    res.writeHead(upstreamStatus, 'private-status-text', { 'set-cookie': 'upstream-private-cookie' });
    res.end(JSON.stringify({ path: req.url, authorization: req.headers.authorization, body: Buffer.concat(chunks).toString() }));
  }));
  const provider = await start(createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    seen.push({ path: req.url, authorization: req.headers.authorization, body: Buffer.concat(chunks).toString() });
    if (providerMode === 'redirect') { res.writeHead(302, { location: '/should-not-follow' }).end(); return; }
    if (providerMode === 'bad') { res.writeHead(502).end('internal-provider-detail'); return; }
    if (providerMode === 'oversized') { res.end('x'.repeat(70_000)); return; }
    res.end(JSON.stringify({ choices: [{ message: { content: 'Check the request schema.' } }] }));
  }));
  const app = await start(createApp({ workspaceRoot: root, diagnosis: {
    endpoint: provider + '/v1/chat/completions', model: 'fixture-model', apiKey: 'provider-key',
  } }));
  const { token } = await (await fetch(app + '/api/session', { headers: { 'X-LocalPulse-Bootstrap': '1' } })).json();
  const headers = { 'X-LocalPulse-Token': token, 'Content-Type': 'application/json' };
  const env = { version: 1, name: 'Dev', variables: { key: { secret: 'auth' } } };
  expect((await fetch(app + '/api/environments/dev', { method: 'POST', headers, body: JSON.stringify(env) })).status).toBe(201);
  const request = { ...requestDoc, method: 'POST', url: upstream + '/private-path?key=private-query',
    auth: { kind: 'bearer', token: '{{key}}' }, body: { kind: 'raw', text: 'private-body' } };
  async function send(diagnose?: boolean): Promise<SendResult> {
    const response = await fetch(app + '/api/send', { method: 'POST', headers,
      body: JSON.stringify({ request, environment: 'dev', diagnose }) });
    expect(response.status).toBe(200);
    return response.json() as Promise<SendResult>;
  }

  expect((await send()).diagnosis).toBeUndefined();
  expect((await send(false)).diagnosis).toBeUndefined();
  for (const status of [201, 302]) {
    upstreamStatus = status;
    expect((await send(true)).diagnosis).toBeUndefined();
  }
  expect(seen).toEqual([]);

  upstreamStatus = 422;
  const result = await send(true);
  expect(result).toMatchObject({ status: 422, diagnosis: { kind: 'advice', text: 'Check the request schema.' } });
  expect(result.body).toContain(fixtureSecret);
  expect(seen[0]).toMatchObject({ path: '/v1/chat/completions', authorization: 'Bearer provider-key' });
  expect(JSON.parse(seen[0]!.body).messages[1].content).toBe('{"method":"POST","status":422}');
  for (const forbidden of [fixtureSecret, 'private-path', 'private-query', 'private-body',
    'private-status-text', 'upstream-private-cookie', 'provider-key', upstream]) {
    expect(seen[0]!.body).not.toContain(forbidden);
  }

  upstreamStatus = 503;
  for (const mode of ['bad', 'redirect', 'oversized']) {
    providerMode = mode;
    const previous = seen.length;
    const failed = await send(true);
    expect(failed).toMatchObject({ status: 503, diagnosis: { kind: 'unavailable' } });
    expect(failed.body).toContain(fixtureSecret);
    expect(JSON.stringify(failed)).not.toContain('internal-provider-detail');
    expect(seen).toHaveLength(previous + 1);
  }

  const history = await (await fetch(app + '/api/history', { headers })).text();
  expect(history).not.toContain('diagnosis');
  expect(history).not.toContain('request schema');
});

test('opting in without configuration still returns the real HTTP response', async () => {
  const upstream = await start(createServer((_req, res) => res.writeHead(404).end('not found')));
  const app = await start(createApp({ workspaceRoot: await tempWorkspace() }));
  const { token } = await (await fetch(app + '/api/session', { headers: { 'X-LocalPulse-Bootstrap': '1' } })).json();
  const response = await fetch(app + '/api/send', { method: 'POST', headers: {
    'X-LocalPulse-Token': token, 'Content-Type': 'application/json',
  }, body: JSON.stringify({ request: { ...requestDoc, url: upstream }, diagnose: true }) });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: 404, body: 'not found', diagnosis: { kind: 'not_configured' } });
});
