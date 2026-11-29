import { useCallback, useRef, useState } from 'react';
import { api } from './api';
import type { RequestLocation } from './api';
import { CollectionTree } from './collection-tree';
import { Resource, useResource } from './resource';

import { RequestEditor } from './request-editor';
import type { DraftGuard, EditorContext } from './request-editor';

function OpenRequest({ location, context }: { location: RequestLocation; context: EditorContext }) {
  const load = useCallback((signal: AbortSignal) => api.request(location, signal), [location]);
  const request = useResource(load);
  return <Resource resource={request}>{initial =>
    <RequestEditor initial={initial} initialLocation={location} context={context} />
  }</Resource>;
}

export function App() {
  const collections = useResource(api.collections);
  const environments = useResource(api.environments);
  const history = useResource(api.history);
  const [location, setLocation] = useState<RequestLocation>();
  const [environment, setEnvironment] = useState('');
  const [savedDraft, setSavedDraft] = useState<RequestLocation>();
  const [editorKey, setEditorKey] = useState(0);
  const guard = useRef<DraftGuard>({ busy: false, dirty: false });
  const available = collections.state.status === 'ready' ? collections.state.value.collections : [];
  const context: EditorContext = {
    collections: available,
    environment,
    guard,
    onSaved: target => {
      if (!location) setSavedDraft(target);
      collections.reload();
    },
    onCollectionCreated: collections.reload,
    onSent: history.reload,
  };

  function open(next?: RequestLocation) {
    const current = location ?? savedDraft;
    if (next && next.collection === current?.collection && next.path === current.path) return;
    if (guard.current.busy || (guard.current.dirty && !window.confirm('Discard unsaved request changes?'))) return;
    guard.current.dirty = false;
    setSavedDraft(undefined);
    setLocation(next);
    setEditorKey(key => key + 1);
  }

  return <main className="workbench">
    <header className="masthead">
      <div className="brand">
        <svg aria-hidden="true" viewBox="0 0 32 32" width="32" height="32">
          <path d="M2 17h7l4-10 5 18 4-8h8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
        <h1>LocalPulse</h1>
      </div>
      <div className="environment">
        <Resource resource={environments}>{({ environments: entries }) => <>
          <label htmlFor="environment">Environment</label>
          <select id="environment" value={environment} onChange={event => setEnvironment(event.target.value)}>
            <option value="">No environment</option>
            {entries.map(entry => 'name' in entry
              ? <option key={entry.path} value={entry.path}>{entry.name}</option>
              : <option key={entry.path} disabled>{entry.path} (unreadable)</option>)}
          </select>
        </>}</Resource>
      </div>
    </header>
    <div className="panes">
      <nav className="pane sidebar" aria-labelledby="collections-heading">
        <div className="pane-heading">
          <h2 id="collections-heading">Collections</h2>
          <button type="button" onClick={() => open()}>New request</button>
        </div>
        <Resource resource={collections}>{index =>
          <CollectionTree collections={index.collections} selected={location ?? savedDraft} onSelect={open} />
        }</Resource>
      </nav>
      <section className="pane request-pane" aria-label="Request">
        {location ? <OpenRequest key={editorKey} location={location} context={context} />
          : <RequestEditor key={editorKey} context={context} />}
      </section>
      <aside className="pane history" aria-labelledby="history-heading">
        <h2 id="history-heading">History</h2>
        <Resource resource={history}>{({ entries }) => entries.length ? <ol className="history-list">
          {entries.map(entry => <li key={entry.id}>
            <div><strong>{entry.status}</strong><time dateTime={entry.at}>{new Date(entry.at).toLocaleString()}</time></div>
            <span>{entry.elapsedMs} ms / {entry.sizeBytes} B</span>
          </li>)}
        </ol> : <p className="muted">No requests sent yet.</p>}</Resource>
      </aside>
    </div>
  </main>;
}
