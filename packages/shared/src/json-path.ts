import type { JsonValue } from './json-types/infer.js';

type Step = { kind: 'key'; key: string } | { kind: 'index'; index: number } | { kind: 'wildcard' };
const maxMatches = 1000;
const invalid = () => new Error('Unsupported JSONPath. Use $, .name, [0], ["name"], or [*].');

function parse(path: string): Step[] {
  if (path.length > 1024) throw new Error('JSONPath exceeds the length limit.');
  path = path.trim();
  if (!path.startsWith('$')) throw invalid();
  const steps: Step[] = [];
  let i = 1;
  while (i < path.length) {
    if (steps.length === 32) throw new Error('JSONPath exceeds the step limit.');
    if (path[i] === '.') {
      const name = /^(\*|[A-Za-z_$][\w$]*)/.exec(path.slice(++i))?.[0];
      if (!name) throw invalid();
      steps.push(name === '*' ? { kind: 'wildcard' } : { kind: 'key', key: name });
      i += name.length;
      continue;
    }
    if (path[i++] !== '[') throw invalid();
    const tail = path.slice(i);
    const simple = /^(\*|0|[1-9]\d*)\]/.exec(tail);
    if (simple) {
      const index = Number(simple[1]);
      if (simple[1] !== '*' && !Number.isSafeInteger(index)) throw invalid();
      steps.push(simple[1] === '*' ? { kind: 'wildcard' } : { kind: 'index', index });
      i += simple[0].length;
      continue;
    }
    const quoted = /^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\]/.exec(tail);
    if (!quoted) throw invalid();
    const literal = quoted[1]!;
    try {
      // Normalize single quotes to a JSON string, then decode data only.
      const json = literal[0] === '"' ? literal : '"' + literal.slice(1, -1)
        .replace(/\\.|"/g, token => token === "\\'" ? "'" : token === '"' ? '\\"' : token) + '"';
      steps.push({ kind: 'key', key: JSON.parse(json) as string });
    } catch {
      throw invalid();
    }
    i += quoted[0].length;
  }
  return steps;
}

/** Evaluate a bounded, child-only JSONPath subset against parsed JSON data. */
export function selectJsonPath(value: JsonValue, path: string): JsonValue[] {
  let matches = [value];
  for (const step of parse(path)) {
    const next: JsonValue[] = [];
    const add = (item: JsonValue) => {
      if (next.length >= maxMatches) throw new Error('JSONPath exceeds the match limit.');
      next.push(item);
    };
    for (const item of matches) {
      if (item === null || typeof item !== 'object') continue;
      const children = item as Readonly<Record<string, JsonValue>>;
      if (step.kind === 'wildcard') {
        for (const key in children) if (Object.hasOwn(children, key)) add(children[key]!);
      } else if (step.kind === 'index' ? Array.isArray(item) : !Array.isArray(item)) {
        const key = step.kind === 'index' ? String(step.index) : step.key;
        if (Object.hasOwn(children, key)) add(children[key]!);
      }
    }
    matches = next;
  }
  return matches;
}
