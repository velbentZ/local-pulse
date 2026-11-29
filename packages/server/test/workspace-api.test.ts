import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { start } from './http-fixture.js';
import { collectionDoc, requestDoc, tempWorkspace } from './workspace-fixture.js';

test('workspace routes use the local token and expose document CRUD and moves', async () => {
  const origin = await start(createApp({ workspaceRoot: await tempWorkspace() }));
  const collection = '/api/collections/example';
  const request = collection + '/requests/nested/status';
  const session = await fetch(origin + '/api/session', { headers: { 'X-LocalPulse-Bootstrap': '1' } });
  const { token } = await session.json();
  const call = (path: string, method = 'GET', body?: object) => fetch(origin + path, {
    method, headers: { 'X-LocalPulse-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  expect((await fetch(origin + '/api/collections')).status).toBe(401);
  expect((await fetch(origin + collection, { headers: { 'X-LocalPulse-Token': token, Origin: 'https://outside.example' } })).status).toBe(403);
  expect((await call(collection, 'POST', { ...collectionDoc, version: 2 })).status).toBe(400);
  expect((await call(collection, 'POST', collectionDoc)).status).toBe(201);
  expect(await (await call(collection)).json()).toEqual(collectionDoc);
  expect((await call(request, 'POST', requestDoc)).status).toBe(201);
  expect((await call(request, 'POST', requestDoc)).status).toBe(409);
  expect((await call(request, 'PUT', { ...requestDoc, name: 'New name' })).status).toBe(200);
  expect((await (await call(request)).json()).name).toBe('New name');
  expect((await call(request, 'PATCH', { path: 'new/status' })).status).toBe(200);
  expect((await call(request)).status).toBe(404);
  expect(await (await call('/api/collections')).json()).toEqual({
    collections: [{ path: 'example', document: collectionDoc, requests: ['new/status'], groups: ['nested', 'new'] }],
  });
  expect((await call(collection + '/requests/new%2fstatus')).status).toBe(400);
  expect((await call(collection + '/groups/empty', 'POST')).status).toBe(201);
  expect((await call(collection + '/groups/new', 'PATCH', { path: 'moved' })).status).toBe(200);
  expect((await call(collection + '/groups/empty', 'DELETE')).status).toBe(200);
  expect((await call(collection, 'DELETE')).status).toBe(409);
  expect((await call(collection + '/requests/moved/status', 'DELETE')).status).toBe(200);
  expect((await call(collection + '/groups/nested', 'DELETE')).status).toBe(200);
  expect((await call(collection + '/groups/moved', 'DELETE')).status).toBe(200);
  expect((await call(collection, 'DELETE')).status).toBe(200);
});
