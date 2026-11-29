import { createServer } from 'node:http';
import { expect, test } from 'vitest';
import type { MaterializedRequest } from '@localpulse/shared';
import * as runner from '../src/http-runner.js';
import { start } from './http-fixture.js';

const draft = (url: string, overrides: Partial<MaterializedRequest> = {}): MaterializedRequest =>
  ({ url, method: 'GET', headers: [], body: null, ...overrides });

test('preserves ordered request and response headers, and measures UTF-8 bytes', async () => {
  const target = await start(createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.writeHead(201, ['X-Result', 'one', 'X-Result', 'two']);
    res.end(JSON.stringify({
      method: req.method, url: req.url, body: Buffer.concat(chunks).toString(), headers: req.rawHeaders,
    }));
  }));
  const result = await runner.runHttpRequest(draft(target + '/echo?a=1&a=2#local', {
    method: 'POST', headers: [['X-Repeat', 'one'], ['X-Repeat', 'two']], body: '你好',
  }));
  expect(result).toMatchObject({ status: 201, statusText: 'Created', bodyEncoding: 'utf8' });
  expect(result.headers.filter(([name]) => name === 'X-Result')).toEqual([['X-Result', 'one'], ['X-Result', 'two']]);
  expect(result.elapsedMs).toBeGreaterThanOrEqual(0);
  expect(result.sizeBytes).toBe(Buffer.byteLength(result.body));
  const payload = JSON.parse(result.body);
  expect(payload).toMatchObject({ method: 'POST', url: '/echo?a=1&a=2', body: '你好' });
  expect(payload.headers.slice(0, 4)).toEqual(['X-Repeat', 'one', 'X-Repeat', 'two']);
  expect(payload.headers).toContain(new URL(target).host);
});

test('preserves a binary body and reports wire body bytes', async () => {
  const bytes = Buffer.from([255, 0, 9]);
  const target = await start(createServer((_req, res) => res.end(bytes)));
  await expect(runner.runHttpRequest(draft(target))).resolves.toMatchObject({
    sizeBytes: 3, body: '/wAJ', bodyEncoding: 'base64',
  });
});

test('returns a redirect without visiting its destination', async () => {
  let visits = 0;
  const next = await start(createServer((_req, res) => { visits++; res.end(); }));
  const target = await start(createServer((_req, res) => res.writeHead(307, { location: next }).end('Moved')));
  const result = await runner.runHttpRequest(draft(target));
  expect(result.status).toBe(307);
  expect(result.body).toBe('Moved');
  expect(result.headers).toContainEqual(['location', next]);
  expect(visits).toBe(0);
});

test('times out when the upstream stalls mid-body', async () => {
  const target = await start(createServer((_req, res) => { res.write('first'); }));
  await expect(runner.runHttpRequest(draft(target), { timeoutMs: 200 })).rejects.toMatchObject({ code: 'timeout' });
});

test('caps streamed response bytes when there is no declared length', async () => {
  const target = await start(createServer((_req, res) => {
    res.write('abc');
    res.end('def');
  }));
  await expect(runner.runHttpRequest(draft(target), { maxResponseBytes: 5 }))
    .rejects.toMatchObject({ code: 'response_too_large' });
});

test('rejects oversized request bodies before connecting', async () => {
  let visits = 0;
  const target = await start(createServer((_req, res) => { visits++; res.end(); }));
  await expect(runner.runHttpRequest(draft(target, { method: 'POST', body: '你好' }), { maxRequestBytes: 5 }))
    .rejects.toMatchObject({ code: 'request_too_large' });
  expect(visits).toBe(0);
});

test.each([
  ['file:///tmp/example', {}],
  ['http://sample-user:sample-value@127.0.0.1/', {}],
  ['http://127.0.0.1', { method: 'CONNECT' }],
  ['http://127.0.0.1', { headers: [['Transfer-Encoding', 'chunked']] }],
  ['http://127.0.0.1', { headers: [['Host', 'localhost'], ['host', 'localhost']] }],
  ['http://127.0.0.1', { method: 'POST', body: '123', headers: [['Content-Length', '2']] }],
  ['http://127.0.0.1', { headers: [['X-Test', 'bad\r\nheader']] }],
] satisfies [string, Partial<MaterializedRequest>][] )('rejects unsafe target or HTTP framing: %s %j', async (url, options) => {
  await expect(runner.runHttpRequest(draft(url, options))).rejects.toMatchObject({ code: 'invalid_request' });
});

test('does not count a HEAD response’s declared resource length as received bytes', async () => {
  const target = await start(createServer((_req, res) => res.writeHead(200, { 'content-length': '10000' }).end()));
  await expect(runner.runHttpRequest(draft(target, { method: 'HEAD' }), { maxResponseBytes: 5 }))
    .resolves.toMatchObject({ sizeBytes: 0, body: '' });
});
