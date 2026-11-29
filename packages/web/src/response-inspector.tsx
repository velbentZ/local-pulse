import { useId, useMemo, useState } from 'react';
import { selectJsonPath } from '@localpulse/shared';
import type { JsonValue, SendResult } from '@localpulse/shared';
import { JsonTree } from './json-tree';
import { ResponseTypesDialog } from './response-types-dialog';
import { errorText } from './resource';

function parseBody(body: string, encoding: SendResult['bodyEncoding']): JsonValue | undefined {
  if (encoding === 'base64') return undefined;
  try {
    return JSON.parse(body, (_key, value: unknown) => {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Number exceeds the JSON preview range.');
      return value;
    }) as JsonValue;
  } catch { return undefined; }
}

export function ResponseInspector({ result }: { result: SendResult }) {
  const id = useId();
  const { body, bodyEncoding } = result;
  const json = useMemo(() => parseBody(body, bodyEncoding), [body, bodyEncoding]);
  const [raw, setRaw] = useState(false);
  const [path, setPath] = useState('');
  const [matches, setMatches] = useState<JsonValue[]>();
  const [error, setError] = useState('');
  const [showTypes, setShowTypes] = useState(false);
  const [revision, setRevision] = useState(0);
  return <section className="send-result" aria-label="Latest response">
    <h2>Response</h2>
    <p className="response-metrics" role="status">
      <strong className="response-status" data-error={result.status >= 400}>{result.status} {result.statusText}</strong>{' '}
      <span>{result.elapsedMs} ms / {result.sizeBytes} B</span>
    </p>
    {result.historyRecorded === false && <p className="problem">The response could not be added to history.</p>}
    <details className="response-headers">
      <summary>Response headers ({result.headers.length})</summary>
      {result.headers.length === 0 ? <p className="muted">No response headers.</p> : <table>
        <thead><tr><th scope="col">Name</th><th scope="col">Value</th></tr></thead>
        <tbody>{result.headers.map(([key, value], index) => <tr key={index}><th scope="row">{key}</th><td>{value}</td></tr>)}</tbody>
      </table>}
    </details>
    {json !== undefined && <div className="actions response-actions">
      <button type="button" onClick={() => setRaw(!raw)}>{raw ? 'JSON body' : 'Raw body'}</button>
      <button type="button" onClick={() => setShowTypes(true)}>Generate types</button>
    </div>}
    {json !== undefined && !raw ? <>
      <form role="search" aria-label="Filter response JSON" className="response-filter" onSubmit={event => {
        event.preventDefault();
        setError('');
        try { setMatches(path.trim() ? selectJsonPath(json, path) : undefined); }
        catch (error) { setMatches(undefined); setError(errorText(error)); }
        setRevision(value => value + 1);
      }}>
        <div className="field">
          <label htmlFor={id}>JSONPath</label>
          <input id={id} value={path} placeholder="$.items[*].id" maxLength={1024} spellCheck={false}
            aria-describedby={id + '-hint'} onChange={event => setPath(event.target.value)} />
        </div>
        <button type="submit">Filter</button>
      </form>
      <p className="muted response-hint" id={id + '-hint'}>Select fields, array indices or wildcards. Submit an empty path to clear.</p>
      {error && <p className="problem" role="alert">{error}</p>}
      {matches !== undefined && <p role="status">{matches.length} {matches.length === 1 ? 'match' : 'matches'}</p>}
      {(matches === undefined || matches.length > 0) && <div className="json-tree">
        <JsonTree key={revision} value={matches ?? json} />
      </div>}
    </> : body.length ? <>
      <h3>{bodyEncoding === 'base64' ? 'Base64 body' : 'Raw body'}</h3>
      <pre className="response-body" tabIndex={0} role="region" aria-label="Response body"><code>{body}</code></pre>
    </> : <p className="muted">No response body.</p>}
    {result.diagnosis && <section className="response-diagnosis" aria-label="AI diagnosis">
      <h3>AI diagnosis</h3>
      {result.diagnosis.kind === 'advice' ? <p>{result.diagnosis.text}</p>
        : <p className="muted">{result.diagnosis.kind === 'not_configured'
          ? 'No AI provider is configured.' : 'The AI provider could not return advice.'}</p>}
    </section>}
    {showTypes && json !== undefined && <ResponseTypesDialog value={json} onDismiss={() => setShowTypes(false)} />}
  </section>;
}
