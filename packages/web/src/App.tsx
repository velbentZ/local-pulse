import { useCallback, useState } from 'react';
import { api } from './api';
import type { RequestLocation } from './api';
import { CollectionTree } from './collection-tree';
import { Resource, useResource } from './resource';

function OpenRequest({ location }: { location: RequestLocation }) {
  const load = useCallback((signal: AbortSignal) => api.request(location, signal), [location]);
  const request = useResource(load);
  return <Resource resource={request}>{document => <>
    <h2>{document.name}</h2>
    <p className="endpoint"><strong>{document.method}</strong> <code>{document.url}</code></p>
  </>}</Resource>;
}

export function App() {
  const collections = useResource(api.collections);
  const environments = useResource(api.environments);
  const history = useResource(api.history);
  const [location, setLocation] = useState<RequestLocation>();
  const [environment, setEnvironment] = useState('');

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
        <h2 id="collections-heading">Collections</h2>
        <Resource resource={collections}>{index =>
          <CollectionTree collections={index.collections} selected={location} onSelect={setLocation} />
        }</Resource>
      </nav>
      <section className="pane request-pane" aria-label="Request">
        {location ? <>
          <p className="path">{location.collection}/{location.path}</p>
          <OpenRequest location={location} />
        </> : <div className="welcome">
          <h2>Request workbench</h2>
          <p className="muted">Open a request from your collections to get started.</p>
        </div>}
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
