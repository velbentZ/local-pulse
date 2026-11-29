import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { importCurl } from '@localpulse/shared';
import type { EnvironmentDocument, RequestDocument, SnippetFormat } from '@localpulse/shared';
import { api } from './api';
import type { CollectionEntry, RequestLocation } from './api';
import { buildSnippet } from './draft';
import { TextField } from './request-fields';
import { errorText, Resource, useResource } from './resource';

function Modal({ title, onDismiss, children, busy = false }: {
  title: string; onDismiss: () => void; children: ReactNode; busy?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={event => {
    event.preventDefault();
    if (!busy) onDismiss();
  }}>
    <h2 id={id}>{title}</h2>
    {children}
  </dialog>;
}

export function ImportDialog({ onDismiss, onImport }: {
  onDismiss: () => void; onImport: (value: RequestDocument) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  return <Modal title="Import cURL" onDismiss={onDismiss}>
    <form onSubmit={event => {
      event.preventDefault();
      try { onImport(importCurl(text)); } catch (error) { setError(errorText(error)); }
    }}>
      <div className="field">
        <label htmlFor={id}>cURL command</label>
        <textarea id={id} rows={7} value={text} spellCheck={false} autoFocus
          onChange={event => { setText(event.target.value); setError(''); }} />
      </div>
      {error && <p className="problem" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" onClick={onDismiss}>Cancel</button>
        <button className="primary" type="submit" disabled={!text.trim()}>Import request</button>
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
  try { snippet = buildSnippet(draft, environment, format); } catch (error) { failure = errorText(error); }
  useEffect(() => setFeedback(''), [snippet]);
  return <>
    <div className="field">
      <label htmlFor={id}>Format</label>
      <select id={id} value={format} autoFocus onChange={event => setFormat(event.target.value as SnippetFormat)}>
        <option value="curl">cURL</option><option value="fetch">Fetch</option><option value="axios">Axios</option>
      </select>
    </div>
    {failure ? <p className="problem" role="alert">{failure}</p> : <>
      <p className="muted">Replace any LOCALPULSE_SECRET placeholders before running this snippet. For Basic auth, replace LOCALPULSE_SECRET_BASIC_AUTH with the Base64 encoding of username:password.</p>
      <div className="field">
        <label htmlFor={id + '-snippet'}>Generated snippet</label>
        <textarea id={id + '-snippet'} value={snippet} rows={8} readOnly onFocus={event => event.currentTarget.select()} />
      </div>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(snippet); setFeedback('Copied.'); }
        catch { setFeedback('Select and copy the snippet manually.'); }
      }}>Copy snippet</button>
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
  return <Modal title="Export snippet" onDismiss={onDismiss}>
    {environment ? <EnvironmentSnippet key={environment} id={environment} draft={draft} /> : <Snippet draft={draft} />}
    <div className="actions"><button type="button" onClick={onDismiss}>Close</button></div>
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
  return <Modal title="Save request" onDismiss={onDismiss} busy={busy}>
    <form onSubmit={event => {
      event.preventDefault();
      onSave({ collection: collection || newId.trim(), path: path.trim() }, collection ? undefined : newName.trim());
    }}>
      <fieldset disabled={busy}>
        <div className="field">
          <label htmlFor={id}>Collection</label>
          <select id={id} autoFocus value={collection} onChange={event => setCollection(event.target.value)}>
            {entries.map(entry => <option key={entry.path} value={entry.path}>
              {entry.document.name} ({entry.path})
            </option>)}
            <option value="">Create a collection</option>
          </select>
        </div>
        {!collection && <>
          <TextField label="Collection ID" value={newId} onChange={setNewId} />
          <TextField label="Collection name" value={newName} onChange={setNewName} />
        </>}
        <TextField label="Request path" name="path" value={path} onChange={setPath} />
        <p className="muted">Use folder/request for a request inside a folder.</p>
        <div className="actions">
          <button type="button" onClick={onDismiss}>Cancel</button>
          <button type="submit" className="primary">Save</button>
        </div>
      </fieldset>
      {busy && <p role="status">Saving…</p>}
      {error && <p role="alert" className="problem">{error}</p>}
    </form>
  </Modal>;
}
