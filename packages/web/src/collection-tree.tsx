import type { CollectionEntry, RequestLocation } from './api';

type Folder = { name: string; groups: Map<string, Folder>; requests: { name: string; path: string }[] };
const folder = (name: string): Folder => ({ name, groups: new Map(), requests: [] });

export function buildTree(groups: string[], requests: string[]) {
  const root = folder('');
  function locate(parts: string[]) {
    let current = root;
    for (const part of parts) {
      let child = current.groups.get(part);
      if (!child) {
        child = folder(part);
        current.groups.set(part, child);
      }
      current = child;
    }
    return current;
  }
  for (const path of groups) locate(path.split('/'));
  for (const path of requests) {
    const parts = path.split('/');
    const name = parts.pop()!;
    locate(parts).requests.push({ name, path });
  }
  return root;
}

type Selection = { selected: RequestLocation | undefined; onSelect: (location: RequestLocation) => void };

function Branch({ branch, collection, selected, onSelect }: Selection & { branch: Folder; collection: string }) {
  if (!branch.groups.size && !branch.requests.length) return <p className="muted empty-branch">Empty folder</p>;
  return <ul className="tree-list">
    {[...branch.groups.values()].map(group => <li key={'group:' + group.name}>
      <details open>
        <summary>{group.name}</summary>
        <Branch branch={group} collection={collection} selected={selected} onSelect={onSelect} />
      </details>
    </li>)}
    {branch.requests.map(({ path, name }) => <li key={'request:' + path}>
      <button type="button" data-request={path} className="request-link"
        aria-current={selected?.collection === collection && selected.path === path ? true : undefined}
        onClick={() => onSelect({ collection, path })}>{name}</button>
    </li>)}
  </ul>;
}

export function CollectionTree({ collections, ...selection }: Selection & { collections: CollectionEntry[] }) {
  if (!collections.length) return <p className="muted">No collections yet.</p>;
  return <ul className="collection-list">
    {collections.map(entry => <li key={entry.path}>
      <details open>
        <summary>{'document' in entry ? entry.document.name : entry.path}</summary>
        {'invalid' in entry && <p className="problem">Collection metadata is unreadable.</p>}
        <Branch branch={buildTree(entry.groups, entry.requests)} collection={entry.path} {...selection} />
      </details>
    </li>)}
  </ul>;
}
