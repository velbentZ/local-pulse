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
    expect(host.textContent).toContain('本地服务出错（HTTP 500）');
    expect(host.textContent).toContain('empty');
    const select = host.querySelector('select')!;
    await act(async () => {
      select.value = 'dev';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(select.value).toBe('dev');
    await act(async () => host.querySelector<HTMLButtonElement>('button[data-request]')!.click());
    expect(host.querySelector<HTMLInputElement>('input[name="requestName"]')?.value).toBe('Inspect');
    expect(host.querySelector('[aria-current="true"]')).not.toBeNull();
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === '重试')!.click());
    expect(host.textContent).toContain('尚未发送请求。');
    expect(collectionCalls).toBe(1);
    expect(transport.mock.calls.filter(([path]) => path === '/api/session')).toHaveLength(1);
  } finally {
    await act(async () => root.unmount());
  }
});

test('imports a draft, keeps secret references unresolved in snippets, then saves and sends it', async () => {
  let saved: unknown;
  let sent: unknown;
  let historyReads = 0;
  let sendAttempts = 0;
  const transport = vi.fn((path: string, init?: RequestInit) => {
    if (path === '/api/session') return reply({ token: 'test-session' });
    if (path === '/api/collections') return reply({ collections: [
      { path: 'demo', document: { name: 'Demo' }, groups: [], requests: [] },
    ] });
    if (path === '/api/environments') return reply({ environments: [{ path: 'dev', name: 'Development' }] });
    if (path === '/api/environments/dev') return reply({ version: 1, name: 'Development',
      variables: { credential: { secret: 'file-key' } } });
    if (path === '/api/history') {
      historyReads++;
      return reply({ entries: [] });
    }
    if (path === '/api/collections/demo/requests/tools/check' && init?.method === 'POST') {
      saved = JSON.parse(String(init.body));
      return reply(saved, 201);
    }
    if (path === '/api/send') {
      if (++sendAttempts === 2) return reply({ error: 'Upstream timed out', code: 'timeout' }, 504);
      sent = JSON.parse(String(init?.body));
      return reply({ status: 422, statusText: 'Unprocessable Content', headers: [], elapsedMs: 18,
        sizeBytes: 5, body: 'error', bodyEncoding: 'utf8', historyRecorded: false,
        ...(sendAttempts === 3 ? { diagnosis: { kind: 'advice', text: 'Check the request body schema.' } } : {}) });
    }
    throw new Error(path);
  });
  vi.stubGlobal('fetch', transport);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // jsdom does not implement modal behavior. Test the dialog's React content and actions.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const button = (name: string) => [...host.querySelectorAll('button')].find(item => item.textContent === name)!;
  const click = async (name: string) => act(async () => button(name).click());
  const input = async (element: HTMLInputElement | HTMLTextAreaElement, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  try {
    await act(async () => root.render(<App />));
    const select = host.querySelector('select')!;
    await act(async () => {
      select.value = 'dev';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click('导入 cURL');
    await input(host.querySelector('dialog textarea')!, 'wget https://example.test/check');
    await click('导入请求');
    expect(host.querySelector('dialog [role="alert"]')?.textContent).toBe('请输入以 curl 开头的命令。');
    await input(host.querySelector('dialog textarea')!,
      "curl 'https://example.test/check' -H 'X-Key: {{credential}}' --json '{\"probe\":true}'");
    await click('导入请求');
    expect(host.querySelector<HTMLInputElement>('input[name="url"]')?.value).toBe('https://example.test/check');
    await click('导出代码片段');
    expect(host.querySelector<HTMLTextAreaElement>('dialog textarea')?.value).toContain('LOCALPULSE_SECRET_CREDENTIAL');
    expect(host.querySelector<HTMLTextAreaElement>('dialog textarea')?.value).not.toContain('file-key');
    await click('关闭');
    await click('保存请求');
    await input(host.querySelector('dialog input[name="path"]')!, 'tools/check');
    await click('保存');
    expect(saved).toMatchObject({ method: 'POST', headers: expect.arrayContaining([
      { key: 'X-Key', value: '{{credential}}', enabled: true },
    ]), body: { kind: 'json', text: '{"probe":true}' } });
    await click('发送');
    expect(sent).toEqual({ request: saved, environment: 'dev' });
    expect(host.textContent).toContain('422 Unprocessable Content');
    expect(host.textContent).toContain('未能将此响应写入历史记录');
    expect(historyReads).toBe(2);
    await click('发送');
    expect(host.textContent).toContain('目标服务响应超时');
    expect(host.querySelector('[aria-label="最新响应"]')).toBeNull();
    expect(historyReads).toBe(2);
    const diagnosis = host.querySelector<HTMLInputElement>('input[name="diagnose"]')!;
    expect(diagnosis.checked).toBe(false);
    await act(async () => diagnosis.click());
    expect(transport.mock.calls.filter(([path]) => path === '/api/send')).toHaveLength(2);
    await click('发送');
    expect(sent).toMatchObject({ diagnose: true });
    expect(host.textContent).toContain('Check the request body schema.');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
  }
});
