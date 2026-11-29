import { variableNamePattern } from './variable-name.js';

const placeholder = new RegExp(String.raw`\{\{\s*(${variableNamePattern.source})\s*\}\}`, 'g');
const maxDepth = 64;
const maxSize = 8 * 1024 * 1024;
const maxReferences = 100_000;

export type TemplateVariables = Readonly<Record<string, string | { readonly literal: string }>>;

export function interpolateTemplate(template: string, variables: TemplateVariables): string {
  let references = 0;

  function expand(source: string, chain: readonly string[]): string {
    if (source.length > maxSize) throw new Error('Template size limit exceeded');
    const parts: string[] = [];
    let length = 0;
    let offset = 0;

    function append(part: string) {
      length += part.length;
      if (length > maxSize) throw new Error('Expanded template size limit exceeded');
      parts.push(part);
    }

    for (const match of source.matchAll(placeholder)) {
      const name = match[1]!;
      const path = [...chain, name];
      if (chain.includes(name)) throw new Error(`Variable cycle: ${path.join(' -> ')}`);
      if (path.length > maxDepth) throw new Error(`Variable depth limit exceeded: ${path.join(' -> ')}`);
      if (++references > maxReferences) throw new Error('Template reference limit exceeded');
      if (!Object.hasOwn(variables, name)) throw new Error(`Missing variable: ${path.join(' -> ')}`);
      append(source.slice(offset, match.index));
      const value = variables[name]!;
      append(typeof value === 'string' ? expand(value, path) : value.literal);
      offset = match.index + match[0].length;
    }
    append(source.slice(offset));
    return parts.join('');
  }

  return expand(template, []);
}
