// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';

const reply = (data: unknown, status = 200) => Promise.resolve(Response.json(data, { status }));
const request = { version: 1, name: 'Inspect', method: 'GET', url: 'https://example.test',
  query: [], headers: [], auth: { kind: 'none' }, body: { kind: 'none' } };

afterEach(() => vi.unstubAllGlobals());

test('opens a nested request, selects an environment and retries only the failed history panel', async () => {
  let historyCalls = 0;
  let collectionCalls = 0;
  const transport = vi.fn((path: string) => {
    if (path === '/api/session') return reply({ token: 'test-session' });
    if (path === '/api/collections') {
      collectionCalls++;
      return reply({ collections: [{ path: 'demo', document: { name: 'Demo' },
        groups: ['tools', 'tools/empty'], requests: ['tools/inspect'] }] });
    }
    if (path === '/api/environments') return reply({ environments: [{ path: 'dev', name: 'Development' }] });
    if (path === '/api/history') return ++historyCalls === 1
      ? reply({ error: 'History unavailable' }, 500)
      : reply({ entries: [] });
    if (path === '/api/collections/demo/requests/tools/inspect') return reply(request);
    throw new Error(path);
  });
  vi.stubGlobal('fetch', transport);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<App />));
    expect(host.textContent).toContain('History unavailable');
    expect(host.textContent).toContain('empty');
    const select = host.querySelector('select')!;
    await act(async () => {
      select.value = 'dev';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(select.value).toBe('dev');
    await act(async () => host.querySelector<HTMLButtonElement>('button[data-request]')!.click());
    expect(host.textContent).toContain('Inspect');
    expect(host.querySelector('[aria-current="true"]')).not.toBeNull();
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === 'Retry')!.click());
    expect(host.textContent).toContain('No requests sent yet.');
    expect(collectionCalls).toBe(1);
    expect(transport.mock.calls.filter(([path]) => path === '/api/session')).toHaveLength(1);
  } finally {
    await act(async () => root.unmount());
  }
});
