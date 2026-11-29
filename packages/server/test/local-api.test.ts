import { createServer, request } from 'node:http';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { start } from './http-fixture.js';
import { tempWorkspace } from './workspace-fixture.js';

const bootstrapHeaders = { 'x-localpulse-bootstrap': '1' };
const getSession = (base: string) => fetch(base + '/api/session', { headers: bootstrapHeaders });
async function tokenFor(base: string): Promise<string> {
  const session = await getSession(base);
  expect(session.ok).toBe(true);
  return (await session.json()).token;
}
const send = (base: string, token?: string, payload = '{}') => fetch(base + '/api/send', {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token ? { 'x-localpulse-token': token } : {}) },
  body: payload,
});
const document = (url: string) => ({
  version: 1, name: 'Probe', method: 'POST', url,
  query: [{ key: 'q', value: 'one two', enabled: true }, { key: 'q', value: '三', enabled: true }],
  headers: [{ key: 'X-Custom', value: 'enabled', enabled: true }],
  auth: { kind: 'bearer', token: 'fixture-token' },
  body: { kind: 'json', text: '{"hello":"世界"}' },
});

test('rejects a mismatched host, foreign or opaque origin and unsolicited bootstrap', async () => {
  const base = await start(createApp());
  const hostStatus = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(base + '/api/session', { headers: { ...bootstrapHeaders, host: 'foreign.example' } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end();
  });
  expect(hostStatus).toBe(403);
  for (const origin of ['https://foreign.example', 'null', 'http://127.0.0.1:9999']) {
    const response = await fetch(base + '/api/session', { headers: { ...bootstrapHeaders, origin } });
    expect(response.status).toBe(403);
    expect(response.headers.has('access-control-allow-origin')).toBe(false);
  }
  expect((await fetch(base + '/api/session')).status).toBe(403);
  const crossOrigin = await fetch(base + '/api/session', { headers: { ...bootstrapHeaders, 'sec-fetch-site': 'same-site' } });
  expect(crossOrigin.status).toBe(403);
  const sameOrigin = await fetch(base + '/api/session', { headers: { ...bootstrapHeaders, origin: base } });
  expect(sameOrigin.status).toBe(200);
  expect(sameOrigin.headers.get('cache-control')).toBe('no-store');
});

test('keeps the token stable for a server and rejects missing, invalid or stale tokens', async () => {
  const first = await start(createApp());
  const second = await start(createApp());
  const token = await tokenFor(first);
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  expect(await tokenFor(first)).toBe(token);
  expect(await tokenFor(second)).not.toBe(token);
  expect((await send(first)).status).toBe(401);
  expect((await send(first, 'wrong')).status).toBe(401);
  expect((await send(second, token)).status).toBe(401);
});

test('runs one authenticated, materialized request and returns the upstream response and metrics', async () => {
  const app = await start(createApp({ workspaceRoot: await tempWorkspace() }));
  const upstream = await start(createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.writeHead(422, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      method: req.method, query: req.url, received: Buffer.concat(chunks).toString(),
      authorization: req.headers.authorization, type: req.headers['content-type'], custom: req.headers['x-custom'],
    }));
  }));
  const response = await send(app, await tokenFor(app), JSON.stringify({ request: document(upstream + '/echo?source=existing') }));
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result).toMatchObject({ status: 422, bodyEncoding: 'utf8', elapsedMs: expect.any(Number) });
  expect(result.sizeBytes).toBe(Buffer.byteLength(result.body));
  expect(JSON.parse(result.body)).toEqual({
    method: 'POST', query: '/echo?source=existing&q=one+two&q=%E4%B8%89',
    received: '{"hello":"世界"}', authorization: 'Bearer fixture-token',
    type: 'application/json', custom: 'enabled',
  });
});

test('returns safe errors for malformed or non-HTTP input', async () => {
  const app = await start(createApp());
  const token = await tokenFor(app);
  expect((await send(app, token, '{missing')).status).toBe(400);
  const denied = await send(app, token, JSON.stringify({ request: document('file:///sample-value') }));
  expect(denied.status).toBe(400);
  expect(await denied.text()).not.toContain('sample-value');
});

test('rejects an oversized JSON upload before waiting for its body', async () => {
  const app = await start(createApp());
  const token = await tokenFor(app);
  const status = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(app + '/api/send', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': 2 * 1024 * 1024 + 1,
        'x-localpulse-token': token,
      },
    }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.flushHeaders();
  });
  expect(status).toBe(413);
});

test('caps JSON received with chunked framing and no declared size', async () => {
  const app = await start(createApp());
  const token = await tokenFor(app);
  const status = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(app + '/api/send', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'transfer-encoding': 'chunked',
        'x-localpulse-token': token,
      },
    }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end(Buffer.alloc(2 * 1024 * 1024 + 1, ' '));
  });
  expect(status).toBe(413);
});

test('returns a gateway timeout with a safe error code when upstream stalls', async () => {
  const app = await start(createApp());
  const upstream = await start(createServer(() => {}));
  const response = await send(app, await tokenFor(app), JSON.stringify({
    request: document(upstream), timeoutMs: 200,
  }));
  expect(response.status).toBe(504);
  expect(await response.json()).toEqual({ error: 'Upstream request timed out', code: 'timeout' });
});

test('restricts the configured development proxy to the matching origin', async () => {
  const base = await start(createApp({ developmentHost: '127.0.0.1:5173' }));
  async function status(host: string, origin: string) {
    return new Promise<number | undefined>((resolve, reject) => {
      const req = request(base + '/api/session', { headers: { ...bootstrapHeaders, host, origin } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
  }
  expect(await status('127.0.0.1:5173', 'http://127.0.0.1:5173')).toBe(200);
  expect(await status('127.0.0.1:5173', base)).toBe(403);
});
