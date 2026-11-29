export function curlError(message: string): never {
  throw new Error('cURL import: ' + message);
}

/** Read a single POSIX-style command, without expanding any shell expressions. */
export function tokenizeCurl(command: string): string[] {
  if (command.includes('\0')) curlError('NUL is not allowed');
  if (command.length > 8 * 1024 * 1024) curlError('command size limit exceeded');

  const tokens: string[] = [];
  let word = '';
  let active = false;
  let ended = false;
  let quote: "'" | '"' | undefined;
  function flush() {
    if (active) tokens.push(word);
    word = '';
    active = false;
  }

  for (let i = 0; i < command.length; i++) {
    const char = command[i]!;
    const next = command[i + 1];
    if (quote === "'") {
      if (char === quote) quote = undefined;
      else word += char;
    } else if (char === '\\') {
      if (next === '\n' || (next === '\r' && command[i + 2] === '\n')) {
        i += next === '\n' ? 1 : 2;
      } else {
        if (ended || next === undefined) curlError('unexpected escape');
        if (!quote || /["\\$\x60]/.test(next)) {
          word += next;
          i++;
        } else {
          word += char;
        }
        active = true;
      }
    } else if (quote === '"') {
      if (char === quote) quote = undefined;
      else if (char === '$' || char === '\x60') curlError('shell expansion is not supported');
      else word += char;
    } else if (char === ' ' || char === '\t' || char === '\r' || char === '\n') {
      flush();
      if ((char === '\r' || char === '\n') && tokens.length) ended = true;
    } else {
      if (ended) curlError('expected a single command; use line continuations');
      if (char === "'" || char === '"') quote = char;
      else if (/[$\x60;&|<>()*?\[\]{}]/.test(char) || (!active && (char === '#' || char === '~'))) {
        curlError('unquoted shell syntax is not supported');
      } else word += char;
      active = true;
    }
  }
  if (quote) curlError('unterminated quote');
  flush();
  return tokens;
}
