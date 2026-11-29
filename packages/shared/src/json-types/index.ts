import { emitGo } from './go.js';
import { inferJsonShape } from './infer.js';
import type { JsonValue } from './infer.js';
import { typeName } from './names.js';
import { emitPydantic } from './pydantic.js';
import { emitTypeScript } from './typescript.js';

export type ResponseTypeFormat = 'typescript' | 'go' | 'pydantic';

export function generateResponseTypes(value: JsonValue, format: ResponseTypeFormat, rootName = 'Response'): string {
  const shape = inferJsonShape(value);
  const root = typeName(rootName, 'Response');
  switch (format) {
    case 'typescript': return emitTypeScript(shape, root);
    case 'go': return emitGo(shape, root);
    case 'pydantic': return emitPydantic(shape, root);
  }
}
