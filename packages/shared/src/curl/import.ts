import { isHttpToken, parseHttpUrl, validHeaderValue } from '../materialize.js';
import { documentVersion } from '../schema/document.js';
import type { RequestAuth, RequestBody, RequestDocument, RequestRow } from '../schema/request.js';
import { parseCurlOptions } from './options.js';
import { curlError, tokenizeCurl } from './tokens.js';

function row(key: string, value: string): RequestRow {
  return { key, value, enabled: true };
}

function readUrl(value: string, globOff: boolean): URL {
  let url: URL;
  try {
    url = parseHttpUrl(value);
  } catch {
    curlError('expected an absolute HTTP(S) URL without credentials');
  }
  // Square brackets in the authority may delimit an IPv6 address.
  if (!globOff && /[{}\[\]]/.test(value.replace(/^https?:\/\/[^/?#]*/i, ''))) {
    curlError('URL globbing is not supported');
  }
  return url;
}

function encodeData(value: string): string {
  const separator = value.indexOf('=');
  if (separator < 0 && value.includes('@')) curlError('file and stdin inputs are not supported');
  const content = separator < 0 ? value : value.slice(separator + 1);
  const prefix = separator > 0 ? value.slice(0, separator + 1) : '';
  // cURL escapes the value with the RFC 3986 unreserved set and uses + for spaces.
  try {
    return prefix + encodeURIComponent(content).replace(/%20/g, '+').replace(/[!'()*]/g, (char) =>
      '%' + char.charCodeAt(0).toString(16).toUpperCase());
  } catch {
    curlError('invalid Unicode in URL-encoded data');
  }
}

function editableRows(text: string): RequestRow[] | null {
  const pairs = new URLSearchParams(text);
  // Keep opaque or signed parameters byte-for-byte instead of re-encoding them.
  return pairs.toString() === text ? Array.from(pairs, ([key, value]) => row(key, value)) : null;
}

function bodyDocument(
  text: string, contentType: string | undefined, defaultType: string | undefined,
): RequestBody {
  const mediaType = (contentType ?? defaultType)?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType === 'application/json' || mediaType?.endsWith('+json')) {
    return { kind: 'json', text };
  }
  if (mediaType === 'application/x-www-form-urlencoded' && text) {
    const fields = editableRows(text);
    if (fields) return { kind: 'form', fields };
  }
  return defaultType === undefined ? { kind: 'raw', text } : { kind: 'raw', text, contentType: defaultType };
}

export function importCurl(command: string): RequestDocument {
  const options = parseCurlOptions(tokenizeCurl(command));
  const targets: string[] = [];
  const payload: string[] = [];
  const headers: RequestRow[] = [];
  const suppressed = new Set<string>();
  let auth: RequestAuth = { kind: 'none' };
  let method: string | undefined;
  let json = false;
  let otherData = false;
  let get = false;
  let head = false;
  let globOff = false;

  for (const { name, value } of options) {
    switch (name) {
      case 'url': targets.push(value); break;
      case 'request': method = value; break;
      case 'get': get = true; break;
      case 'head': head = true; break;
      case 'globoff': globOff = true; break;
      case 'user': {
        const colon = value.indexOf(':');
        if (colon < 0) curlError('Basic auth requires username:password');
        auth = { kind: 'basic', username: value.slice(0, colon), password: value.slice(colon + 1) };
        break;
      }
      case 'header': {
        const colon = value.indexOf(':');
        const empty = colon < 0 && value.endsWith(';');
        const key = empty ? value.slice(0, -1) : value.slice(0, colon);
        if (value.startsWith('@')) curlError('file and stdin inputs are not supported');
        if ((colon < 0 && !empty) || !isHttpToken(key)) curlError('invalid header name');
        const content = empty ? '' : value.slice(colon + 1);
        if (!validHeaderValue(content)) curlError('invalid header value');
        if (!empty && !content.trim()) suppressed.add(key.toLowerCase());
        else headers.push(row(key, content.replace(/^[ \t]+|[ \t]+$/g, '')));
        break;
      }
      case 'data-urlencode':
        otherData = true;
        payload.push(encodeData(value));
        break;
      case 'json':
      case 'data':
      case 'data-ascii':
      case 'data-binary':
      case 'data-raw':
        if (name !== 'data-raw' && value.startsWith('@')) curlError('file and stdin inputs are not supported');
        if (name === 'json') json = true;
        else otherData = true;
        payload.push(value);
        break;
    }
  }

  if (targets.length !== 1) curlError('expected exactly one URL');
  if (method !== undefined && !isHttpToken(method)) curlError('invalid HTTP method');
  if (json && otherData) curlError('mixing --json and other data options is not supported');
  if (head && !get && payload.length) curlError('HEAD with data requires --get');
  if (headers.some(({ key }) => suppressed.has(key.toLowerCase()))) curlError('conflicting header options');

  const url = readUrl(targets[0]!, globOff);
  const firstNonempty = payload.findIndex((part) => part.length > 0);
  const data = firstNonempty < 0 ? '' : payload.slice(firstNonempty).join(json ? '' : '&');
  if (get && data) {
    const appended = data.split('#', 1)[0]!;
    if (/[\u0000-\u0020\u007f]/.test(appended)) curlError('invalid query data; use --data-urlencode');
    if (appended) {
      const encoded = appended.replace(/%[0-9a-f]{2}/gi, (escape) => escape.toLowerCase());
      url.search = (url.search ? url.search + '&' : '?') + encoded;
    }
  }
  url.hash = '';
  const query = editableRows(url.search.slice(1));
  if (query) url.search = '';

  function getHeader(key: string): string | undefined {
    return headers.find((entry) => entry.key.toLowerCase() === key)?.value;
  }
  if (getHeader('authorization') !== undefined || suppressed.has('authorization')) auth = { kind: 'none' };
  if (json && getHeader('content-type') === undefined && !suppressed.has('content-type')) {
    headers.push(row('Content-Type', 'application/json'));
  }
  if (json && getHeader('accept') === undefined && !suppressed.has('accept')) {
    headers.push(row('Accept', 'application/json'));
  }
  const hasBody = !get && payload.length > 0;
  const contentType = getHeader('content-type');
  const defaultType = contentType === undefined && !suppressed.has('content-type')
    ? 'application/x-www-form-urlencoded' : undefined;

  return {
    version: documentVersion,
    name: 'Imported request',
    method: method ?? (head ? 'HEAD' : hasBody ? 'POST' : 'GET'),
    url: url.href,
    query: query ?? [],
    headers,
    auth,
    body: hasBody ? bodyDocument(data, contentType, defaultType) : { kind: 'none' },
  };
}
