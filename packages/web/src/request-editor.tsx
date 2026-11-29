import { useId, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { RequestDocument, SendResult } from '@localpulse/shared';
import { api } from './api';
import type { CollectionEntry, RequestLocation } from './api';
import { newDraft, validateDraft, validateLocation } from './draft';
import { ExportDialog, ImportDialog, SaveDialog } from './request-dialogs';
import { AuthFields, BodyFields, Rows, TextField } from './request-fields';
import { ResponseInspector } from './response-inspector';
import { errorText } from './resource';

export type DraftGuard = { busy: boolean; dirty: boolean };

export type EditorContext = {
  collections: CollectionEntry[];
  environment: string;
  guard: MutableRefObject<DraftGuard>;
  onSaved: (location: RequestLocation) => void;
  onCollectionCreated: () => void;
  onSent: () => void;
};

export function RequestEditor({ initial, initialLocation, context }: {
  initial?: RequestDocument; initialLocation?: RequestLocation; context: EditorContext;
}) {
  const diagnosisId = useId();
  const [diagnose, setDiagnose] = useState(false);
  const [draft, setDraft] = useState(initial ?? newDraft);
  const [location, setLocation] = useState(initialLocation);
  const [dialog, setDialog] = useState<'import' | 'export' | 'save'>();
  const [pending, setPending] = useState<'send' | 'save'>();
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [response, setResponse] = useState<SendResult>();
  const [exchange, setExchange] = useState(0);
  const created = useRef(new Set<string>());
  const { guard } = context;

  function edit(patch: Partial<RequestDocument>) {
    guard.current.dirty = true;
    setDraft(value => ({ ...value, ...patch }));
    setNotice('');
    setError('');
  }

  async function run(action: 'send' | 'save', work: () => Promise<void>, report: (message: string) => void) {
    if (guard.current.busy) return;
    guard.current.busy = true;
    setPending(action);
    setNotice('');
    setError('');
    report('');
    try {
      await work();
    } catch (error) {
      report(errorText(error));
    } finally {
      guard.current.busy = false;
      setPending(undefined);
    }
  }

  function save(target: RequestLocation, newCollectionName?: string) {
    const report = location ? setError : setSaveError;
    void run('save', async () => {
      const document = validateDraft(draft);
      validateLocation(target);
      if (newCollectionName !== undefined && !created.current.has(target.collection)) {
        if (!newCollectionName) throw new Error('Enter a collection name.');
        await api.createCollection(target.collection, { version: 1, name: newCollectionName });
        created.current.add(target.collection);
        context.onCollectionCreated();
      }
      await api.saveRequest(target, document, !location);
      guard.current.dirty = false;
      setLocation(target);
      setDialog(undefined);
      setNotice('Request saved.');
      context.onSaved(target);
    }, report);
  }

  function send() {
    void run('send', async () => {
      setResponse(undefined);
      setExchange(value => value + 1);
      const request = validateDraft(draft);
      const result = await api.send({
        request, ...(context.environment ? { environment: context.environment } : {}), ...(diagnose ? { diagnose: true } : {}),
      });
      setResponse(result);
      context.onSent();
    }, setError);
  }

  return <>
    {location && <p className="path">{location.collection}/{location.path}</p>}
    <h2>Request builder</h2>
    <div className="actions editor-actions">
      <button type="button" disabled={!!pending} onClick={() => setDialog('import')}>Import cURL</button>
      <button type="button" disabled={!!pending} onClick={() => setDialog('export')}>Export snippet</button>
      <button type="button" disabled={!!pending} onClick={() => {
        if (location) save(location);
        else { setSaveError(''); setDialog('save'); }
      }}>Save request</button>
      <button type="button" className="primary" disabled={!!pending} onClick={send}>Send</button>
    </div>
    <div className="diagnosis-option">
      <label htmlFor={diagnosisId}>
        <input id={diagnosisId} name="diagnose" type="checkbox" checked={diagnose} disabled={!!pending}
          aria-describedby={diagnosisId + '-help'} onChange={event => setDiagnose(event.target.checked)} />
        Diagnose HTTP errors with AI
      </label>
      <p className="muted" id={diagnosisId + '-help'}>
        For 4xx or 5xx responses, the configured provider receives only the HTTP method and status code.
      </p>
    </div>
    {pending && !dialog && <p role="status">{pending === 'send' ? 'Sending…' : 'Saving…'}</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="problem" role="alert">{error}</p>}
    <fieldset className="editor-fields" disabled={!!pending}>
      <legend className="sr-only">Request fields</legend>
      <TextField label="Request name" name="requestName" value={draft.name} onChange={name => edit({ name })} />
      <div className="endpoint-fields">
        <TextField label="Method" value={draft.method} onChange={method => edit({ method })} />
        <TextField label="URL" name="url" value={draft.url} onChange={url => edit({ url })} />
      </div>
      <Rows label="Query parameters" rows={draft.query} onChange={query => edit({ query })} />
      <Rows label="Headers" rows={draft.headers} onChange={headers => edit({ headers })} />
      <AuthFields auth={draft.auth} onChange={auth => edit({ auth })} />
      <BodyFields body={draft.body} onChange={body => edit({ body })} />
    </fieldset>
    {response && <ResponseInspector key={exchange} result={response} />}
    {dialog === 'import' && <ImportDialog onDismiss={() => setDialog(undefined)} onImport={document => {
      edit(document);
      setDialog(undefined);
    }} />}
    {dialog === 'export' && <ExportDialog draft={draft} environment={context.environment} onDismiss={() => setDialog(undefined)} />}
    {dialog === 'save' && <SaveDialog collections={context.collections} error={saveError}
      busy={pending === 'save'} onDismiss={() => setDialog(undefined)} onSave={save} />}
  </>;
}
