import { environmentSchema, requestSchema } from '@localpulse/shared';
import type { CollectionDocument, HistoryEntry, RequestDocument, SendRequest, SendResult } from '@localpulse/shared';

import { localApiError } from './error-messages';

export type CollectionEntry = { path: string; groups: string[]; requests: string[] } &
  ({ document: CollectionDocument } | { invalid: true });
export type EnvironmentEntry = { path: string } & ({ name: string } | { invalid: true });
export type RequestLocation = { collection: string; path: string };

export function requestRoute({ collection, path }: RequestLocation) {
  return '/api/collections/' + encodeURIComponent(collection) + '/requests/' +
    path.split('/').map(encodeURIComponent).join('/');
}

async function readJson<T>(response: Response): Promise<T> {
  const value = await response.json().catch(() => null);
  if (!response.ok) {
    throw localApiError(response.status, value?.code, value?.error);
  }
  if (value === null) throw new Error('本地 API 未返回有效的 JSON。');
  return value as T;
}

export function createApi(transport: typeof fetch = (...args) => fetch(...args)) {
  let session: Promise<string> | undefined;
  async function fetchLocal(path: string, init: RequestInit) {
    try { return await transport(path, init); }
    catch (error) {
      if (init.signal?.aborted) throw error;
      throw new Error('无法连接 LocalPulse 本地服务，请确认服务已启动。', { cause: error });
    }
  }
  function getSession() {
    session ??= fetchLocal('/api/session', {
      headers: { 'X-LocalPulse-Bootstrap': '1' }, cache: 'no-store',
    }).then(readJson<{ token: string }>).then(({ token }) => {
      if (typeof token !== 'string' || !token) throw new Error('本地 API 未返回会话令牌。');
      return token;
    }).catch((error: unknown) => {
      session = undefined;
      throw error;
    });
    return session;
  }

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const send = async (token: string) => {
      init.signal?.throwIfAborted();
      const headers = new Headers(init.headers);
      headers.set('X-LocalPulse-Token', token);
      return fetchLocal(path, { ...init, headers, cache: 'no-store' });
    };
    const previous = getSession();
    let response = await send(await previous);
    // The server rejects an invalid token before handling the route.
    if (response.status === 401) {
      await response.body?.cancel();
      if (session === previous) session = undefined;
      response = await send(await getSession());
    }
    return readJson<T>(response);
  }

  function write<T>(path: string, method: 'POST' | 'PUT', body: unknown) {
    return call<T>(path, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  }

  return {
    environment: async (id: string, signal: AbortSignal) => environmentSchema.parse(
      await call<unknown>('/api/environments/' + encodeURIComponent(id), { signal })),
    createCollection: (id: string, document: CollectionDocument) =>
      write<CollectionDocument>('/api/collections/' + encodeURIComponent(id), 'POST', document),
    saveRequest: (location: RequestLocation, document: RequestDocument, create: boolean) =>
      write<RequestDocument>(requestRoute(location), create ? 'POST' : 'PUT', document),
    send: (request: SendRequest) => write<SendResult>('/api/send', 'POST', request),
    collections: (signal: AbortSignal) => call<{ collections: CollectionEntry[] }>('/api/collections', { signal }),
    environments: (signal: AbortSignal) => call<{ environments: EnvironmentEntry[] }>('/api/environments', { signal }),
    history: (signal: AbortSignal) => call<{ entries: HistoryEntry[] }>('/api/history', { signal }),
    request: async (location: RequestLocation, signal: AbortSignal) =>
      requestSchema.parse(await call<unknown>(requestRoute(location), { signal })),
  };
}

export const api = createApi();
