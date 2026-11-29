import { interpolateTemplate, type TemplateVariables } from './interpolation.js';
import type { RequestBody, RequestDocument, RequestRow } from './schema/request.js';

type TextResolver = (text: string) => string;
export type HeaderPair = [name: string, value: string];

export interface MaterializedRequest {
  method: string;
  url: string;
  headers: HeaderPair[];
  body: string | null;
}

function resolveRows(rows: readonly RequestRow[], resolve: TextResolver): HeaderPair[] {
  return rows.filter((row) => row.enabled).map(({ key, value }) => [resolve(key), resolve(value)]);
}

function serializeBody(
  body: RequestBody, resolve: TextResolver,
): { text: string | null; contentType?: string } {
  switch (body.kind) {
    case 'none': return { text: null };
    case 'raw': return {
      text: resolve(body.text),
      ...(body.contentType === undefined ? {} : { contentType: resolve(body.contentType) }),
    };
    case 'form': return {
      text: new URLSearchParams(resolveRows(body.fields, resolve)).toString(),
      contentType: 'application/x-www-form-urlencoded',
    };
    case 'json': {
      const text = resolve(body.text);
      try {
        JSON.parse(text);
      } catch {
        throw new Error('Invalid JSON request body');
      }
      return { text, contentType: 'application/json' };
    }
  }
}

export function isHttpToken(value: string): boolean {
  return /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(value);
}

export function validHeaderValue(value: string): boolean {
  return !/[^\t\x20-\x7e\x80-\xff]/.test(value);
}

export function parseHttpUrl(input: string): URL {
  const url = /^https?:\/\//i.test(input) ? URL.parse(input) : null;
  if (!url || url.username || url.password || /[\u0000-\u0020\u007f\\]/.test(input)) {
    throw new Error('Expected an absolute HTTP(S) URL without credentials');
  }
  return url;
}

function basicCredentials(username: string, password: string): string {
  if (username.includes(':')) throw new Error('Basic auth username cannot contain a colon');
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
}

export function materializeRequest(
  request: RequestDocument, variables: TemplateVariables = {},
): MaterializedRequest {
  const resolve: TextResolver = (text) => interpolateTemplate(text, variables);
  const url = parseHttpUrl(resolve(request.url));
  const query = new URLSearchParams(resolveRows(request.query, resolve));
  let headers = resolveRows(request.headers, resolve);
  function setHeader(name: string, value: string) {
    headers = headers.filter(([key]) => key.toLowerCase() !== name.toLowerCase());
    headers.push([name, value]);
  }

  const { auth } = request;
  if (auth.kind === 'bearer') {
    setHeader('Authorization', `Bearer ${resolve(auth.token)}`);
  } else if (auth.kind === 'basic') {
    setHeader('Authorization', `Basic ${basicCredentials(resolve(auth.username), resolve(auth.password))}`);
  } else if (auth.kind === 'apiKey') {
    const key = resolve(auth.name);
    const value = resolve(auth.value);
    if (auth.in === 'header') setHeader(key, value);
    else query.append(key, value);
  }

  const suffix = query.toString();
  if (suffix) url.search = url.search ? `${url.search}&${suffix}` : suffix;
  url.hash = '';

  const body = serializeBody(request.body, resolve);
  if (body.contentType !== undefined && !headers.some(([key]) => key.toLowerCase() === 'content-type')) {
    headers.push(['Content-Type', body.contentType]);
  }
  for (const [name, value] of headers) {
    if (!isHttpToken(name) || !validHeaderValue(value)) {
      throw new Error('Invalid request header name or value');
    }
  }
  return { method: request.method, url: url.href, headers, body: body.text };
}
