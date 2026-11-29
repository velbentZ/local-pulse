import { useState } from 'react';
import type { JsonValue } from '@localpulse/shared';

const previewSize = 100;
const previewDepth = 24;

export function JsonTree({ value, label, depth = 0 }: { value: JsonValue; label?: string | undefined; depth?: number }) {
  const [open, setOpen] = useState(depth === 0);
  const prefix = label === undefined ? null : <><span className="json-key">{JSON.stringify(label)}</span>: </>;
  if (value === null || typeof value !== 'object') {
    const kind = value === null ? 'literal' : typeof value;
    const text = typeof value === 'string' && value.length > 2000
      ? JSON.stringify(value.slice(0, 2000)) + ' …' : JSON.stringify(value);
    return <div>{prefix}<span className={`json-${kind}`}>{text}</span></div>;
  }
  const array = Array.isArray(value);
  const entries: [string, JsonValue][] = [];
  let truncated = false;
  if (open && depth < previewDepth) {
    const children = value as Readonly<Record<string, JsonValue>>;
    for (const key in children) {
      if (!Object.hasOwn(children, key)) continue;
      if (entries.length === previewSize) { truncated = true; break; }
      entries.push([key, children[key]!]);
    }
  }
  if (depth >= previewDepth) return <div>{prefix}… (preview depth limit)</div>;
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{prefix}{array ? `Array [${value.length}]` : 'Object {…}'}</summary>
    {open && <div className="json-children">
      {entries.map(([key, child]) => <JsonTree key={key} value={child} label={array ? undefined : key} depth={depth + 1} />)}
      {truncated && <p className="muted">Showing the first {previewSize} entries. Use JSONPath or Raw body to see more.</p>}
    </div>}
  </details>;
}
