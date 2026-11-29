import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'The local operation failed.';
}

type State<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; message: string };

export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ load: typeof load; revision: number; state: State<T> }>();
  useEffect(() => {
    const controller = new AbortController();
    function publish(state: State<T>) {
      if (!controller.signal.aborted) setResult({ load, revision, state });
    }
    void load(controller.signal).then(
      value => publish({ status: 'ready', value }),
      error => publish({ status: 'error', message: errorText(error) }),
    );
    return () => controller.abort();
  }, [load, revision]);

  const state: State<T> = result?.load === load && result.revision === revision ? result.state : { status: 'loading' };
  return { state, reload: () => setRevision(value => value + 1) };
}

export function Resource<T>({ resource, children }: {
  resource: ReturnType<typeof useResource<T>>;
  children: (value: T) => ReactNode;
}) {
  const { state, reload } = resource;
  if (state.status === 'loading') return <p className="muted" role="status">Loading…</p>;
  if (state.status === 'error') return <div className="problem">
    <p role="alert">{state.message}</p>
    <button type="button" onClick={reload}>Retry</button>
  </div>;
  return children(state.value);
}
