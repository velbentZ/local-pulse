import type { JsonShape } from './infer.js';
import { typeName, uniqueNames } from './names.js';

// encoding/json's standard struct tag syntax cannot model all possible JSON keys.
const tagName = /^[\p{L}\p{Nd}!#$%&()*+./:;<=>?@\[\]^_{|}~ -]+$/u;

export function emitGo(shape: JsonShape, root: string): string {
  const declarations: string[] = [];
  const name = uniqueNames();
  name(root);
  let needsJson = false;
  const raw = () => {
    needsJson = true;
    return 'json.RawMessage';
  };

  function expression(node: JsonShape, hint: string): string {
    switch (node.kind) {
      case 'boolean': return 'bool';
      case 'integer': return 'int64';
      case 'number': return 'float64';
      case 'string': return 'string';
      case 'unknown': return 'any';
      case 'null': return raw();
      case 'array': return '[]' + expression(node.element, hint);
      case 'object': return declare(node, name(hint));
      case 'union': {
        const [first, second] = node.variants;
        if (node.variants.length === 2 && first && second?.kind === 'null') {
          return '*' + expression(first, hint);
        }
        return raw();
      }
    }
  }

  function declare(node: Extract<JsonShape, { kind: 'object' }>, label: string): string {
    if (node.fields.some(({ key }) => !tagName.test(key))) {
      declarations.push(`// ${label} uses a map to preserve keys that cannot be written as JSON struct tags.\ntype ${label} map[string]${raw()}`);
      return label;
    }
    const fieldName = uniqueNames();
    const lines = node.fields.map(({ key, optional, shape: field }) => {
      const hint = typeName(key, 'Field');
      const nullable = field.kind === 'null' || (field.kind === 'union' && field.variants.some((part) => part.kind === 'null'));
      const valueType = optional && nullable ? raw() : expression(field, hint);
      const pointer = optional && valueType !== 'json.RawMessage' ? '*' : '';
      // "-," represents the actual key "-", which plain "-" would ignore.
      const suffix = optional ? ',omitempty' : key === '-' ? ',' : '';
      const tag = JSON.stringify('json:' + JSON.stringify(key + suffix));
      return `\t${fieldName(hint)} ${pointer}${valueType} ${tag}`;
    });
    declarations.push(lines.length
      ? `type ${label} struct {\n${lines.join('\n')}\n}`
      : `type ${label} struct{}`);
    return label;
  }

  if (shape.kind === 'object') declare(shape, root);
  else {
    const valueType = expression(shape, root + 'Item');
    declarations.push(`type ${root} ${valueType === 'json.RawMessage' ? '= ' : ''}${valueType}`);
  }
  return 'package response\n\n' + (needsJson ? 'import "encoding/json"\n\n' : '') + declarations.join('\n\n') + '\n';
}
