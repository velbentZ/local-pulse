import { curlError } from './tokens.js';

const flags = new Set(['get', 'head', 'basic', 'globoff', 'disable', 'silent', 'show-error', 'include', 'verbose']);
const valued = new Set([
  'url', 'request', 'header', 'user', 'data', 'data-ascii', 'data-raw', 'data-binary', 'data-urlencode', 'json',
]);

const shortOptions = new Map([
  ['X', 'request'], ['H', 'header'], ['u', 'user'], ['d', 'data'], ['G', 'get'], ['I', 'head'],
  ['g', 'globoff'], ['q', 'disable'], ['s', 'silent'], ['S', 'show-error'], ['i', 'include'], ['v', 'verbose'],
]);

export interface CurlOption {
  name: string;
  value: string;
}

export function parseCurlOptions(tokens: readonly string[]): CurlOption[] {
  if (tokens[0] !== 'curl' && tokens[0] !== 'curl.exe') curlError('expected curl at the start of the command');

  let positional = false;
  let i = 1;
  function consumeValue(): string {
    const value = tokens[++i];
    if (value === undefined) curlError('missing option value');
    return value;
  }

  const options: CurlOption[] = [];
  for (; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (!positional && token === '--') {
      positional = true;
    } else if (!positional && token.startsWith('--')) {
      const separator = token.indexOf('=');
      const name = token.slice(2, separator < 0 ? undefined : separator);
      if (valued.has(name)) {
        options.push({ name, value: separator < 0 ? consumeValue() : token.slice(separator + 1) });
      } else if (flags.has(name) && separator < 0) {
        options.push({ name, value: '' });
      } else curlError('unsupported option');
    } else if (!positional && token.startsWith('-')) {
      if (token === '-') curlError('unsupported option');
      for (let j = 1; j < token.length; j++) {
        const name = shortOptions.get(token[j]!);
        if (!name) curlError('unsupported option');
        if (valued.has(name)) {
          options.push({ name, value: token.slice(j + 1) || consumeValue() });
          break;
        }
        options.push({ name, value: '' });
      }
    } else {
      options.push({ name: 'url', value: token });
    }
  }
  return options;
}
