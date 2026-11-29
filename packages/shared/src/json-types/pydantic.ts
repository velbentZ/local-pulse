import type { JsonShape } from './infer.js';
import { snakeName, typeName, uniqueNames } from './names.js';

const reserved = new Set(
  ('and as assert async await bool break case class continue def del elif else except finally float for ' +
  'from global if import in int is lambda list match none nonlocal not or pass raise return str true false ' +
  'try while with yield schema schema_json json copy dict parse_obj parse_raw parse_file from_orm construct ' +
  'update_forward_refs validate').split(' '),
);

function modelName(name: string): string {
  return /^(None|True|False)$/.test(name) ? 'Model' + name : name;
}

export function emitPydantic(shape: JsonShape, root: string): string {
  const declarations: string[] = [];
  const name = uniqueNames();
  root = name(modelName(root));
  let needsTyping = false;

  function expression(node: JsonShape, hint: string): string {
    switch (node.kind) {
      case 'boolean': return 'bool';
      case 'integer': return 'int';
      case 'number': return 'float';
      case 'string': return 'str';
      case 'null': return 'None';
      case 'unknown':
        needsTyping = true;
        return '_typing.Any';
      case 'array': return `list[${expression(node.element, hint)}]`;
      case 'union':
        needsTyping = true;
        return `_typing.Union[${node.variants.map((part) => expression(part, hint)).join(', ')}]`;
      case 'object': return declare(node, name(modelName(hint)));
    }
  }

  function declare(node: Extract<JsonShape, { kind: 'object' }>, label: string): string {
    const fieldName = uniqueNames();
    const fields = node.fields.map(({ key, optional, shape: field }) => {
      const stem = snakeName(key);
      const attribute = fieldName(!stem || /^\d/.test(stem) || key.startsWith('_') || stem.startsWith('model_') || reserved.has(stem)
        ? 'field_' + (stem || 'value') : stem);
      const annotation = expression(field, typeName(key, 'Field'));
      const args: string[] = [];
      if (optional) args.push('default=None');
      if (attribute !== key) args.push('alias=' + JSON.stringify(key));
      const assignment = args.length ? ` = _pydantic.Field(${args.join(', ')})` : '';
      return `    ${attribute}: ${annotation}${assignment}`;
    });
    declarations.push(`class ${label}(_pydantic.BaseModel):\n${fields.join('\n') || '    pass'}`);
    return label;
  }

  if (shape.kind === 'object') declare(shape, root);
  else declarations.push(`class ${root}(_pydantic.RootModel[${expression(shape, root + 'Item')}]):\n    pass`);
  return 'from __future__ import annotations\n\nimport pydantic as _pydantic\n' +
    (needsTyping ? 'import typing as _typing\n' : '') + '\n\n' + declarations.join('\n\n\n') + '\n';
}
