import type { MaterializedRequest } from './materialize.js';

export type SnippetFormat = 'curl' | 'fetch' | 'axios';

function shellQuote(value: string): string {
  if (value.includes('\0')) throw new Error('cURL cannot represent a NUL byte in an argument');
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

function curlSnippet({ method, url, headers, body }: MaterializedRequest): string {
  const methodArg = method === 'HEAD' && body === null ? '--head' : '--request ' + shellQuote(method);
  const args = ['curl --disable --globoff', methodArg, '--url ' + shellQuote(url)];
  for (const [key, value] of headers) {
    args.push('--header ' + shellQuote(value === '' ? key + ';' : key + ': ' + value));
  }
  if (body !== null) {
    if (!headers.some(([key]) => key.toLowerCase() === 'content-type')) args.push("--header 'Content-Type:'");
    args.push('--data-raw ' + shellQuote(body));
  }
  return args.join(' \\\n  ');
}

function fetchSnippet({ method, url, headers, body }: MaterializedRequest): string {
  const upper = method.toUpperCase();
  if (['CONNECT', 'TRACE', 'TRACK'].includes(upper) || (body !== null && ['GET', 'HEAD'].includes(upper))) {
    throw new Error('Fetch cannot represent this ' + upper + ' request');
  }

  const options = [
    '  method: ' + JSON.stringify(method),
    '  headers: ' + JSON.stringify(headers),
    '  redirect: "manual"',
  ];
  // A string body would cause Fetch to insert its own Content-Type if absent.
  if (body !== null) options.push('  body: new TextEncoder().encode(' + JSON.stringify(body) + ')');
  return 'fetch(' + JSON.stringify(url) + ', {\n' + options.join(',\n') + '\n});';
}

function axiosSnippet({ method, url, headers, body }: MaterializedRequest): string {
  const groups = new Map<string, { name: string; values: string[] }>();
  for (const [name, value] of headers) {
    const key = name.toLowerCase();
    const group = groups.get(key);
    if (group) group.values.push(value);
    else groups.set(key, { name, values: [value] });
  }
  const fields = Array.from(groups.values(), ({ name, values }) => (
    '    [' + JSON.stringify(name) + ']: ' + JSON.stringify(values.length === 1 ? values[0] : values)
  ));
  if (!groups.has('content-type')) fields.push('    "Content-Type": false');

  const options = [
    '  method: ' + JSON.stringify(method),
    '  url: ' + JSON.stringify(url),
    '  headers: {\n' + fields.join(',\n') + '\n  }',
    '  maxRedirects: 0',
  ];
  if (body !== null) {
    options.push('  data: ' + JSON.stringify(body), '  transformRequest: [(data) => data]');
  }
  return '// Axios 1.x, Node.js\naxios({\n' + options.join(',\n') + '\n});';
}

export function exportRequestSnippet(request: MaterializedRequest, format: SnippetFormat): string {
  switch (format) {
    case 'curl': return curlSnippet(request);
    case 'fetch': return fetchSnippet(request);
    case 'axios': return axiosSnippet(request);
  }
}
