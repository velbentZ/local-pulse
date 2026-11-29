import { useId } from 'react';
import type { RequestAuth, RequestBody, RequestRow } from '@localpulse/shared';

export function TextField({ label, value, onChange, name, confidential = false }: {
  label: string; value: string; onChange: (value: string) => void; name?: string; confidential?: boolean;
}) {
  const id = useId();
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <input id={id} type={confidential ? 'password' : 'text'} autoComplete="off"
      spellCheck={false} value={value} name={name} onChange={event => onChange(event.target.value)} />
  </div>;
}

export function Rows({ label, rows, onChange }: {
  label: string; rows: RequestRow[]; onChange: (rows: RequestRow[]) => void;
}) {
  const base = useId();
  const update = (index: number, patch: Partial<RequestRow>) =>
    onChange(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <fieldset className="row-fields">
    <legend>{label}</legend>
    {rows.map((row, i) => {
      const id = base + '-' + i;
      return <div className="request-row" key={i}>
        <label className="enable-row" htmlFor={id + '-enabled'}>
          <input id={id + '-enabled'} type="checkbox" checked={row.enabled}
            onChange={event => update(i, { enabled: event.target.checked })} />
          On<span className="sr-only">, {label} row {i + 1}</span>
        </label>
        <div className="field">
          <label htmlFor={id + '-key'}>Key <span className="sr-only">{label} row {i + 1}</span></label>
          <input id={id + '-key'} value={row.key} spellCheck={false}
            onChange={event => update(i, { key: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor={id + '-value'}>Value <span className="sr-only">{label} row {i + 1}</span></label>
          <input id={id + '-value'} value={row.value} spellCheck={false}
            onChange={event => update(i, { value: event.target.value })} />
        </div>
        <button type="button" aria-label={'Remove ' + label + ' row ' + (i + 1)}
          onClick={() => onChange(rows.filter((_, index) => index !== i))}>Remove</button>
      </div>;
    })}
    <button type="button" onClick={() => onChange([...rows, { key: '', value: '', enabled: true }])}>Add row</button>
  </fieldset>;
}

const authDefaults = {
  none: { kind: 'none' },
  bearer: { kind: 'bearer', token: '' },
  basic: { kind: 'basic', username: '', password: '' },
  apiKey: { kind: 'apiKey', in: 'header', name: '', value: '' },
} as const satisfies Record<RequestAuth['kind'], RequestAuth>;

export function AuthFields({ auth, onChange }: { auth: RequestAuth; onChange: (value: RequestAuth) => void }) {
  const id = useId();
  return <fieldset>
    <legend>Authentication</legend>
    <div className="field">
      <label htmlFor={id}>Authentication type</label>
      <select id={id} value={auth.kind} onChange={event => onChange(authDefaults[event.target.value as RequestAuth['kind']])}>
        <option value="none">None</option><option value="bearer">Bearer token</option>
        <option value="basic">Basic</option><option value="apiKey">API key</option>
      </select>
    </div>
    {auth.kind === 'bearer' &&
      <TextField label="Token" confidential value={auth.token} onChange={token => onChange({ ...auth, token })} />}
    {auth.kind === 'basic' && <>
      <TextField label="Username" value={auth.username} onChange={username => onChange({ ...auth, username })} />
      <TextField label="Password" confidential value={auth.password} onChange={password => onChange({ ...auth, password })} />
    </>}
    {auth.kind === 'apiKey' && <>
      <div className="field">
        <label htmlFor={id + '-in'}>Place API key in</label>
        <select id={id + '-in'} value={auth.in} onChange={event => onChange({ ...auth, in: event.target.value === 'query' ? 'query' : 'header' })}>
          <option value="header">Header</option><option value="query">Query</option>
        </select>
      </div>
      <TextField label="Key name" value={auth.name} onChange={name => onChange({ ...auth, name })} />
      <TextField label="Key value" confidential value={auth.value} onChange={value => onChange({ ...auth, value })} />
    </>}
    {auth.kind !== 'none' && <p className="muted">Use a variable such as {'{{token}}'} to avoid saving credentials in the request file.</p>}
  </fieldset>;
}

export function BodyFields({ body, onChange }: { body: RequestBody; onChange: (value: RequestBody) => void }) {
  const id = useId();
  function setKind(kind: string) {
    switch (kind) {
      case 'json': onChange({ kind, text: '' }); break;
      case 'raw': onChange({ kind, text: '' }); break;
      case 'form': onChange({ kind, fields: [] }); break;
      default: onChange({ kind: 'none' });
    }
  }
  return <fieldset>
    <legend>Body</legend>
    <div className="field">
      <label htmlFor={id}>Body type</label>
      <select id={id} value={body.kind} onChange={event => setKind(event.target.value)}>
        <option value="none">None</option><option value="json">JSON</option>
        <option value="form">URL encoded form</option><option value="raw">Raw</option>
      </select>
    </div>
    {body.kind === 'raw' && <TextField label="Content type (optional)" value={body.contentType ?? ''}
      onChange={contentType => onChange(contentType.trim() ? { ...body, contentType } : { kind: 'raw', text: body.text })} />}
    {(body.kind === 'raw' || body.kind === 'json') && <div className="field">
      <label htmlFor={id + '-text'}>Body text</label>
      <textarea id={id + '-text'} rows={6} spellCheck={false} value={body.text}
        onChange={event => onChange({ ...body, text: event.target.value })} />
    </div>}
    {body.kind === 'form' && <Rows label="Form fields" rows={body.fields} onChange={fields => onChange({ ...body, fields })} />}
  </fieldset>;
}
