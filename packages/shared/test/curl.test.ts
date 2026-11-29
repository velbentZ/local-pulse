import { describe, expect, it } from 'vitest';
import * as shared from '../src/index.js';

describe('importCurl', () => {
  it('extracts duplicate query/headers from multiline browser-style commands', () => {
    const request = shared.importCurl([
      "curl 'https://api.example.test/items?tag=a&tag=b' \\",
      "  -XPUT -H 'X-Trace: one' --header='X-Trace: two' \\",
      "  -H 'Content-Type: application/json' --data-raw '{\"name\":\"O'\\''Brien\"}'",
    ].join('\n'));
    expect(request).toMatchObject({
      method: 'PUT', url: 'https://api.example.test/items',
      query: [
        { key: 'tag', value: 'a', enabled: true }, { key: 'tag', value: 'b', enabled: true },
      ],
      headers: [
        { key: 'X-Trace', value: 'one', enabled: true },
        { key: 'X-Trace', value: 'two', enabled: true },
        { key: 'Content-Type', value: 'application/json', enabled: true },
      ],
      body: { kind: 'json', text: '{"name":"O\'Brien"}' },
    });
  });

  it('imports Basic auth and repeated inline encoded form data', () => {
    expect(shared.importCurl(
      "curl -sS -u 'user:pass:word' -d 'a=1' --data-urlencode 'a=a+b' --url https://example.test",
    )).toMatchObject({
      method: 'POST', auth: { kind: 'basic', username: 'user', password: 'pass:word' },
      body: { kind: 'form', fields: [
        { key: 'a', value: '1', enabled: true }, { key: 'a', value: 'a+b', enabled: true },
      ] },
    });
  });

  it('preserves noncanonical query bytes when moving data to the URL', () => {
    const document = shared.importCurl(
      "curl -G 'https://example.test/search?before=a%20b#fragment' --data-urlencode 'q=new york' -d 'q=z'",
    );
    expect(shared.materializeRequest(document)).toMatchObject({
      method: 'GET', url: 'https://example.test/search?before=a%20b&q=new+york&q=z', body: null,
    });
  });

  it('keeps cURL query escaping and a literal leading question mark in appended data', () => {
    const document = shared.importCurl(
      "curl -G --data-raw '?tag=a%2Bb' https://example.test",
    );
    expect(shared.materializeRequest(document).url).toBe('https://example.test/??tag=a%2bb');
  });

  it('joins repeated data like cURL when the first and last values are empty', () => {
    const document = shared.importCurl("curl -d '' -d 'tag=a' -d '' https://example.test");
    expect(shared.materializeRequest(document).body).toBe('tag=a&');
  });

  it('prefers an explicit authorization header over Basic credentials from -u', () => {
    const document = shared.importCurl(
      "curl -u user:pass -H 'Authorization: Bearer example' https://example.test",
    );
    expect(shared.materializeRequest(document).headers).toEqual([['Authorization', 'Bearer example']]);
  });

  it('treats repeated --json data as concatenated fragments and sets JSON headers', () => {
    const document = shared.importCurl("curl --json '{\"items\":' --json '[1]}' https://example.test");
    expect(shared.materializeRequest(document)).toMatchObject({
      method: 'POST', body: '{"items":[1]}',
      headers: [['Content-Type', 'application/json'], ['Accept', 'application/json']],
    });
  });

  it('keeps literal @ and shell syntax inside quoted data or escaped text', () => {
    const document = shared.importCurl(
      "curl -H \"X-Label: \\$value\" --data-raw '@text $(literal); & |' https://example.test",
    );
    expect(shared.materializeRequest(document)).toMatchObject({
      method: 'POST', body: '@text $(literal); & |',
      headers: [['X-Label', '$value'], ['Content-Type', 'application/x-www-form-urlencoded']],
    });
  });

  it('imports HEAD with no body and a deliberately empty header', () => {
    expect(shared.materializeRequest(shared.importCurl("curl -I -H 'X-Empty;' https://example.test")))
      .toMatchObject({ method: 'HEAD', body: null, headers: [['X-Empty', '']] });
  });

  it.each([
    "curl -d @input.json https://example.test",
    "curl --data-urlencode name@- https://example.test",
    "curl --json @input.json https://example.test",
    "curl -H @headers.txt https://example.test",
    "curl --config options.txt https://example.test",
    "curl --form file=@input.txt https://example.test",
    "curl --location https://example.test",
    'curl "https://$HOST/path"',
    'curl "$(command)"',
    'curl https://example.test && curl https://other.test',
    'curl https://example.test; curl https://other.test',
    'curl https://example.test\ncurl https://other.test',
    'curl https://example.test https://other.test',
    "curl 'https://example.test/{one,two}'",
    "curl 'https://example.test/file[1-3]'",
    "curl ftp://example.test",
    "curl 'https://example.test",
    "curl -H",
    'curl -u user https://example.test',
  ])('rejects unsupported or incomplete input: %s', (source) => {
    expect(() => shared.importCurl(source)).toThrow(/cURL/);
  });

  it('rejects malformed Unicode in data that needs URL encoding', () => {
    expect(() => shared.importCurl("curl --data-urlencode 'a=\uD800' https://example.test"))
      .toThrow(/cURL.*Unicode/);
  });

  it('reports unsupported options without exposing pasted values', () => {
    expect(() => shared.importCurl('curl --unknown=example-secret https://example.test'))
      .toThrow(/^cURL import: unsupported option$/);
  });
});
