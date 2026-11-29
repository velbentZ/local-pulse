export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };
type JsonObject = { readonly [key: string]: JsonValue };

type LeafKind = 'unknown' | 'boolean' | 'integer' | 'number' | 'string' | 'null';
type Leaf = { [Kind in LeafKind]: { kind: Kind } }[LeafKind];
export type JsonField = { key: string; optional: boolean; shape: JsonShape };
export type JsonShape = Leaf
  | { kind: 'array'; element: JsonShape }
  | { kind: 'object'; fields: JsonField[] }
  | { kind: 'union'; variants: JsonShape[] };

function isJsonArray(value: JsonValue): value is readonly JsonValue[] {
  return Array.isArray(value);
}

export function inferJsonShape(value: JsonValue): JsonShape {
  let remaining = 50_000;

  function inferGroup(samples: readonly JsonValue[], depth: number): JsonShape {
    if (depth > 64) throw new Error('JSON exceeds the depth limit for type generation');
    remaining -= samples.length;
    if (remaining < 0) throw new Error('JSON exceeds the size limit for type generation');

    const leaves = new Set<LeafKind>();
    const objects: JsonObject[] = [];
    const elements: JsonValue[] = [];
    let hasArray = false;
    for (const sample of samples) {
      if (sample === null) leaves.add('null');
      else if (isJsonArray(sample)) {
        hasArray = true;
        for (const element of sample) {
          if (elements.length >= remaining) throw new Error('JSON exceeds the size limit for type generation');
          elements.push(element);
        }
      } else if (typeof sample === 'object') objects.push(sample);
      else if (typeof sample === 'number') leaves.add(Number.isSafeInteger(sample) ? 'integer' : 'number');
      else leaves.add(typeof sample === 'boolean' ? 'boolean' : 'string');
    }

    const variants: JsonShape[] = [];
    if (leaves.has('boolean')) variants.push({ kind: 'boolean' });
    if (leaves.has('number')) variants.push({ kind: 'number' });
    else if (leaves.has('integer')) variants.push({ kind: 'integer' });
    if (leaves.has('string')) variants.push({ kind: 'string' });
    if (hasArray) variants.push({ kind: 'array', element: inferGroup(elements, depth + 1) });
    if (objects.length > 0) {
      const fields = new Map<string, JsonValue[]>();
      let fieldCount = 0;
      for (const object of objects) {
        for (const key in object) {
          if (!Object.hasOwn(object, key)) continue;
          if (++fieldCount > remaining) throw new Error('JSON exceeds the size limit for type generation');
          const group = fields.get(key);
          if (group) group.push(object[key]!);
          else fields.set(key, [object[key]!]);
        }
      }
      variants.push({ kind: 'object', fields: [...fields.keys()].sort().map((key) => {
        const group = fields.get(key)!;
        return { key, optional: group.length < objects.length, shape: inferGroup(group, depth + 1) };
      }) });
    }
    if (leaves.has('null')) variants.push({ kind: 'null' });
    return variants.length > 1 ? { kind: 'union', variants } : variants[0] ?? { kind: 'unknown' };
  }

  return inferGroup([value], 0);
}
