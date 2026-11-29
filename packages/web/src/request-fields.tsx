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
          启用<span className="sr-only">，{label}第 {i + 1} 行</span>
        </label>
        <div className="field">
          <label htmlFor={id + '-key'}>键 <span className="sr-only">{label}第 {i + 1} 行</span></label>
          <input id={id + '-key'} value={row.key} spellCheck={false}
            onChange={event => update(i, { key: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor={id + '-value'}>值 <span className="sr-only">{label}第 {i + 1} 行</span></label>
          <input id={id + '-value'} value={row.value} spellCheck={false}
            onChange={event => update(i, { value: event.target.value })} />
        </div>
        <button type="button" aria-label={`删除${label}第 ${i + 1} 行`}
          onClick={() => onChange(rows.filter((_, index) => index !== i))}>删除</button>
      </div>;
    })}
    <button type="button" onClick={() => onChange([...rows, { key: '', value: '', enabled: true }])}>添加一行</button>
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
    <legend>身份验证</legend>
    <div className="field">
      <label htmlFor={id}>验证方式</label>
      <select id={id} value={auth.kind} onChange={event => onChange(authDefaults[event.target.value as RequestAuth['kind']])}>
        <option value="none">无</option><option value="bearer">Bearer 令牌</option>
        <option value="basic">Basic 认证</option><option value="apiKey">API 密钥</option>
      </select>
    </div>
    {auth.kind === 'bearer' &&
      <TextField label="令牌" confidential value={auth.token} onChange={token => onChange({ ...auth, token })} />}
    {auth.kind === 'basic' && <>
      <TextField label="用户名" value={auth.username} onChange={username => onChange({ ...auth, username })} />
      <TextField label="密码" confidential value={auth.password} onChange={password => onChange({ ...auth, password })} />
    </>}
    {auth.kind === 'apiKey' && <>
      <div className="field">
        <label htmlFor={id + '-in'}>API 密钥位置</label>
        <select id={id + '-in'} value={auth.in} onChange={event => onChange({ ...auth, in: event.target.value === 'query' ? 'query' : 'header' })}>
          <option value="header">请求头</option><option value="query">查询参数</option>
        </select>
      </div>
      <TextField label="密钥名称" value={auth.name} onChange={name => onChange({ ...auth, name })} />
      <TextField label="密钥值" confidential value={auth.value} onChange={value => onChange({ ...auth, value })} />
    </>}
    {auth.kind !== 'none' && <p className="muted">请使用 {'{{token}}'} 等变量，避免将凭据保存在请求文件中。</p>}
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
    <legend>请求体</legend>
    <div className="field">
      <label htmlFor={id}>请求体类型</label>
      <select id={id} value={body.kind} onChange={event => setKind(event.target.value)}>
        <option value="none">无</option><option value="json">JSON</option>
        <option value="form">URL 编码表单</option><option value="raw">原始文本</option>
      </select>
    </div>
    {body.kind === 'raw' && <TextField label="内容类型（可选）" value={body.contentType ?? ''}
      onChange={contentType => onChange(contentType.trim() ? { ...body, contentType } : { kind: 'raw', text: body.text })} />}
    {(body.kind === 'raw' || body.kind === 'json') && <div className="field">
      <label htmlFor={id + '-text'}>请求体文本</label>
      <textarea id={id + '-text'} rows={6} spellCheck={false} value={body.text}
        onChange={event => onChange({ ...body, text: event.target.value })} />
    </div>}
    {body.kind === 'form' && <Rows label="表单字段" rows={body.fields} onChange={fields => onChange({ ...body, fields })} />}
  </fieldset>;
}
