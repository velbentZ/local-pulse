import type { JsonShape } from './infer.js';
import { typeName, uniqueNames } from './names.js';

export function emitTypeScript(shape: JsonShape, root: string): string {
  const declarations: string[] = [];
  const name = uniqueNames();
  name(root);

  function expression(node: JsonShape, hint: string): string {
    switch (node.kind) {
      case 'integer': return 'number';
      case 'array': {
        const item = expression(node.element, hint);
        return node.element.kind === 'union' ? `(${item})[]` : `${item}[]`;
      }
      case 'union': return [...new Set(node.variants.map((variant) => expression(variant, hint)))].join(' | ');
      case 'object': return declare(node, name(hint));
      default: return node.kind;
    }
  }

  function declare(node: Extract<JsonShape, { kind: 'object' }>, label: string): string {
    const fields = node.fields.map(({ key, optional, shape: field }) =>
      `  ${JSON.stringify(key)}${optional ? '?' : ''}: ${expression(field, typeName(key, 'Field'))};`);
    declarations.push(fields.length
      ? `export interface ${label} {\n${fields.join('\n')}\n}`
      : `export type ${label} = { [key: string]: never };`);
    return label;
  }

  if (shape.kind === 'object') declare(shape, root);
  else declarations.push(`export type ${root} = ${expression(shape, root + 'Item')};`);
  return declarations.join('\n\n') + '\n';
}
