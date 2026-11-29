import { useEffect, useId, useState } from 'react';
import { Modal } from './modal';
import { importCurl } from '@localpulse/shared';
import type { EnvironmentDocument, RequestDocument, SnippetFormat } from '@localpulse/shared';
import { api } from './api';
import type { CollectionEntry, RequestLocation } from './api';
import { buildSnippet } from './draft';
import { TextField } from './request-fields';
import { Resource, useResource } from './resource';
import { errorText } from './error-messages';

export function ImportDialog({ onDismiss, onImport }: {
  onDismiss: () => void; onImport: (value: RequestDocument) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  return <Modal title="导入 cURL" onDismiss={onDismiss}>
    <form onSubmit={event => {
      event.preventDefault();
      try { onImport(importCurl(text)); } catch (error) { setError(errorText(error, '无法导入 cURL 命令，请检查命令格式和选项。')); }
    }}>
      <div className="field">
        <label htmlFor={id}>cURL 命令</label>
        <textarea id={id} rows={7} value={text} spellCheck={false} autoFocus
          onChange={event => { setText(event.target.value); setError(''); }} />
      </div>
      {error && <p className="problem" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" onClick={onDismiss}>取消</button>
        <button className="primary" type="submit" disabled={!text.trim()}>导入请求</button>
      </div>
    </form>
  </Modal>;
}

function Snippet({ draft, environment }: { draft: RequestDocument; environment?: EnvironmentDocument }) {
  const id = useId();
  const [format, setFormat] = useState<SnippetFormat>('curl');
  const [feedback, setFeedback] = useState('');
  let snippet = '';
  let failure = '';
  try { snippet = buildSnippet(draft, environment, format); } catch (error) { failure = errorText(error, '无法生成代码片段，请检查请求内容。'); }
  useEffect(() => setFeedback(''), [snippet]);
  return <>
    <div className="field">
      <label htmlFor={id}>格式</label>
      <select id={id} value={format} autoFocus onChange={event => setFormat(event.target.value as SnippetFormat)}>
        <option value="curl">cURL</option><option value="fetch">Fetch</option><option value="axios">Axios</option>
      </select>
    </div>
    {failure ? <p className="problem" role="alert">{failure}</p> : <>
      <p className="muted">运行前请替换 LOCALPULSE_SECRET 占位符。使用 Basic 认证时，请将 LOCALPULSE_SECRET_BASIC_AUTH 替换为“用户名:密码”的 Base64 编码。</p>
      <div className="field">
        <label htmlFor={id + '-snippet'}>生成的代码片段</label>
        <textarea id={id + '-snippet'} value={snippet} rows={8} readOnly onFocus={event => event.currentTarget.select()} />
      </div>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(snippet); setFeedback('已复制。'); }
        catch { setFeedback('请选中代码片段并手动复制。'); }
      }}>复制代码片段</button>
      <span role="status"> {feedback}</span>
    </>}
  </>;
}

function EnvironmentSnippet({ id, draft }: { id: string; draft: RequestDocument }) {
  // The dialog is mounted for one environment at a time.
  const [load] = useState(() => (signal: AbortSignal) => api.environment(id, signal));
  const resource = useResource(load);
  return <Resource resource={resource}>{environment => <Snippet draft={draft} environment={environment} />}</Resource>;
}

export function ExportDialog({ draft, environment, onDismiss }: {
  draft: RequestDocument; environment: string; onDismiss: () => void;
}) {
  return <Modal title="导出代码片段" onDismiss={onDismiss}>
    {environment ? <EnvironmentSnippet key={environment} id={environment} draft={draft} /> : <Snippet draft={draft} />}
    <div className="actions"><button type="button" onClick={onDismiss}>关闭</button></div>
  </Modal>;
}

export function SaveDialog({ collections, error, busy, onDismiss, onSave }: {
  collections: CollectionEntry[]; error: string; busy: boolean; onDismiss: () => void;
  onSave: (location: RequestLocation, newCollectionName: string | undefined) => void;
}) {
  const id = useId();
  const entries = collections.filter(entry => 'document' in entry);
  const [collection, setCollection] = useState(entries[0]?.path ?? '');
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [path, setPath] = useState('');
  return <Modal title="保存请求" onDismiss={onDismiss} busy={busy}>
    <form onSubmit={event => {
      event.preventDefault();
      onSave({ collection: collection || newId.trim(), path: path.trim() }, collection ? undefined : newName.trim());
    }}>
      <fieldset disabled={busy}>
        <div className="field">
          <label htmlFor={id}>请求集合</label>
          <select id={id} autoFocus value={collection} onChange={event => setCollection(event.target.value)}>
            {entries.map(entry => <option key={entry.path} value={entry.path}>
              {entry.document.name} ({entry.path})
            </option>)}
            <option value="">新建请求集合</option>
          </select>
        </div>
        {!collection && <>
          <TextField label="集合 ID" value={newId} onChange={setNewId} />
          <TextField label="集合名称" value={newName} onChange={setNewName} />
        </>}
        <TextField label="请求路径" name="path" value={path} onChange={setPath} />
        <p className="muted">可用 folder/request 将请求保存到文件夹中。</p>
        <div className="actions">
          <button type="button" onClick={onDismiss}>取消</button>
          <button type="submit" className="primary">保存</button>
        </div>
      </fieldset>
      {busy && <p role="status">正在保存…</p>}
      {error && <p role="alert" className="problem">{error}</p>}
    </form>
  </Modal>;
}
