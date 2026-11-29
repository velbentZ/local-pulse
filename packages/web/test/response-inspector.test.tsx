// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, test, vi } from 'vitest';
import type { SendResult } from '@localpulse/shared';
import { ResponseInspector } from '../src/response-inspector';

const result: SendResult = { status: 422, statusText: 'Invalid', elapsedMs: 7, sizeBytes: 120,
  headers: [['Set-Cookie', 'a=1'], ['x-middle', 'abc'], ['Set-Cookie', 'b=2']],
  bodyEncoding: 'utf8', body: '{"items":[{"id":42,"name":"<img src=x>"},{"id":43}]}',
};

test('inspects ordered headers, filters a JSON response and exports its full type', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const originalShow = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const button = (name: string) => [...host.querySelectorAll('button')].find(b => b.textContent === name)!;
  const filter = async (value: string) => act(async () => {
    const input = host.querySelector('input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  try {
    await act(async () => root.render(<ResponseInspector result={result} />));
    expect(host.textContent).toContain('422 Invalid');
    expect(host.textContent).toContain('7 ms / 120 B');
    expect([...host.querySelectorAll('tbody tr')].map(row => row.textContent))
      .toEqual(['Set-Cookiea=1', 'x-middleabc', 'Set-Cookieb=2']);
    expect(host.querySelector('.json-tree details')).not.toBeNull();
    await filter('$.items[*].id');
    expect(host.textContent).toContain('找到 2 项匹配');
    expect([...host.querySelectorAll('.json-number')].map(node => node.textContent)).toEqual(['42', '43']);
    await filter('$.missing');
    expect(host.textContent).toContain('找到 0 项匹配');
    await filter('$[?(@.id)]');
    expect(host.querySelector('[role=alert]')?.textContent).toContain('不支持此 JSONPath 语法');
    await act(async () => button('生成类型').click());
    const textarea = () => host.querySelector<HTMLTextAreaElement>('dialog textarea')!.value;
    expect(textarea()).toContain('export interface Response');
    expect(textarea()).toContain('"items": Items[]');
    for (const [format, expected] of [['go', 'type Response struct'], ['pydantic', 'class Response(_pydantic.BaseModel)']] as const) {
      await act(async () => {
        const select = host.querySelector<HTMLSelectElement>('dialog select')!;
        select.value = format;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(textarea()).toContain(expected);
    }
    await act(async () => button('关闭').click());
    await act(async () => button('原始响应体').click());
    expect(host.querySelector('pre')?.textContent).toBe(result.body);
    expect(host.querySelector('img')).toBeNull();
    await act(async () => root.render(<ResponseInspector key="binary" result={{ ...result,
      body: 'AAE=', bodyEncoding: 'base64' }} />));
    expect(host.textContent).toContain('Base64');
    expect(host.querySelector('pre')?.textContent).toBe('AAE=');
    expect(button('生成类型')).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    HTMLDialogElement.prototype.showModal = originalShow;
    HTMLDialogElement.prototype.close = originalClose;
    vi.unstubAllGlobals();
  }
});
