import { useId, useMemo, useState } from 'react';
import { selectJsonPath } from '@localpulse/shared';
import type { JsonValue, SendResult } from '@localpulse/shared';
import { JsonTree } from './json-tree';
import { ResponseTypesDialog } from './response-types-dialog';
import { errorText } from './error-messages';

function parseBody(body: string, encoding: SendResult['bodyEncoding']): JsonValue | undefined {
  if (encoding === 'base64') return undefined;
  try {
    return JSON.parse(body, (_key, value: unknown) => {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('数字超出 JSON 预览范围。');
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
  return <section className="send-result" aria-label="最新响应">
    <h2>响应</h2>
    <p className="response-metrics" role="status">
      <strong className="response-status" data-error={result.status >= 400}>{result.status} {result.statusText}</strong>{' '}
      <span>{result.elapsedMs} ms / {result.sizeBytes} B</span>
    </p>
    {result.historyRecorded === false && <p className="problem">未能将此响应写入历史记录。</p>}
    <details className="response-headers">
      <summary>响应头（{result.headers.length}）</summary>
      {result.headers.length === 0 ? <p className="muted">没有响应头。</p> : <table>
        <thead><tr><th scope="col">名称</th><th scope="col">值</th></tr></thead>
        <tbody>{result.headers.map(([key, value], index) => <tr key={index}><th scope="row">{key}</th><td>{value}</td></tr>)}</tbody>
      </table>}
    </details>
    {json !== undefined && <div className="actions response-actions">
      <button type="button" onClick={() => setRaw(!raw)}>{raw ? 'JSON 响应体' : '原始响应体'}</button>
      <button type="button" onClick={() => setShowTypes(true)}>生成类型</button>
    </div>}
    {json !== undefined && !raw ? <>
      <form role="search" aria-label="筛选 JSON 响应" className="response-filter" onSubmit={event => {
        event.preventDefault();
        setError('');
        try { setMatches(path.trim() ? selectJsonPath(json, path) : undefined); }
        catch (error) { setMatches(undefined); setError(errorText(error, '无法筛选响应，请检查 JSONPath。')); }
        setRevision(value => value + 1);
      }}>
        <div className="field">
          <label htmlFor={id}>JSONPath</label>
          <input id={id} value={path} placeholder="$.items[*].id" maxLength={1024} spellCheck={false}
            aria-describedby={id + '-hint'} onChange={event => setPath(event.target.value)} />
        </div>
        <button type="submit">筛选</button>
      </form>
      <p className="muted response-hint" id={id + '-hint'}>支持字段、数组下标和通配符。提交空路径可清除筛选。</p>
      {error && <p className="problem" role="alert">{error}</p>}
      {matches !== undefined && <p role="status">找到 {matches.length} 项匹配</p>}
      {(matches === undefined || matches.length > 0) && <div className="json-tree">
        <JsonTree key={revision} value={matches ?? json} />
      </div>}
    </> : body.length ? <>
      <h3>{bodyEncoding === 'base64' ? 'Base64 响应体' : '原始响应体'}</h3>
      <pre className="response-body" tabIndex={0} role="region" aria-label="响应体"><code>{body}</code></pre>
    </> : <p className="muted">没有响应体。</p>}
    {result.diagnosis && <section className="response-diagnosis" aria-label="AI 诊断">
      <h3>AI 诊断</h3>
      {result.diagnosis.kind === 'advice' ? <p>{result.diagnosis.text}</p>
        : <p className="muted">{result.diagnosis.kind === 'not_configured'
          ? '尚未配置 AI 服务。' : 'AI 服务未能返回诊断建议。'}</p>}
    </section>}
    {showTypes && json !== undefined && <ResponseTypesDialog value={json} onDismiss={() => setShowTypes(false)} />}
  </section>;
}
