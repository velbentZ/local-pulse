import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import * as shared from '../src/index.js';

const request: shared.MaterializedRequest = {
  method: 'PATCH',
  url: 'https://api.example.test/items?tag=a%20b&tag=c',
  headers: [['X-Trace', 'one'], ['x-trace', "two' \${never}"], ['X-Empty', '']],
  body: "@café ' \" $value\nnext",
};

describe('exportRequestSnippet', () => {
  it('round trips quotes, encoded queries, inline @ data and empty headers', () => {
    const snippet = shared.exportRequestSnippet(request, 'curl');
    const restored = shared.materializeRequest(shared.importCurl(snippet));
    expect(restored).toEqual(request);
  });

  it('preserves a deliberately empty body versus no body', () => {
    for (const body of ['', null]) {
      const expected = { ...request, body };
      const snippet = shared.exportRequestSnippet(expected, 'curl');
      expect(shared.materializeRequest(shared.importCurl(snippet))).toEqual(expected);
    }
  });

  it('produces a usable Fetch request with exact UTF-8 data and manual redirects', async () => {
    const script = new Script(shared.exportRequestSnippet(request, 'fetch'));
    const captured: Request = script.runInNewContext({
      TextEncoder,
      fetch: (input: string, init: RequestInit) => new Request(input, init),
    });
    expect(captured.url).toBe(request.url);
    expect(captured.method).toBe('PATCH');
    expect(captured.headers.get('x-trace')).toBe("one, two' \${never}");
    expect(captured.headers.has('content-type')).toBe(false);
    expect(captured.redirect).toBe('manual');
    expect(await captured.text()).toBe(request.body);
  });

  it('passes the exact serialized payload and duplicate header values to Axios', () => {
    const script = new Script(shared.exportRequestSnippet(request, 'axios'));
    const config = script.runInNewContext({ axios: (options: unknown) => options });
    expect(config).toMatchObject({
      url: request.url, method: 'PATCH', maxRedirects: 0,
      headers: { 'X-Trace': ['one', "two' \${never}"], 'X-Empty': '', 'Content-Type': false },
      data: request.body,
    });
    expect(config.transformRequest[0]('{ "untouched": true }')).toBe('{ "untouched": true }');
  });

  it('reports requests that Fetch cannot represent', () => {
    expect(() => shared.exportRequestSnippet({ ...request, method: 'GET' }, 'fetch')).toThrow(/GET/);
    expect(() => shared.exportRequestSnippet({ ...request, method: 'TRACE', body: null }, 'fetch')).toThrow(/TRACE/);
  });

  it('uses cURL HEAD mode so the client does not wait for a response body', () => {
    const snippet = shared.exportRequestSnippet({ ...request, method: 'HEAD', body: null }, 'curl');
    expect(snippet).toMatch(/ --head\b/);
    expect(shared.importCurl(snippet).method).toBe('HEAD');
  });

  it('does not emit a shell argument containing a NUL byte', () => {
    expect(() => shared.exportRequestSnippet({ ...request, body: 'a\0b' }, 'curl')).toThrow(/NUL/);
  });
});
