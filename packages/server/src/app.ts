import { createServer } from 'node:http';
import type { Server } from 'node:http';

export function createApp(): Server {
  return createServer((request, response) => {
    const healthy = request.method === 'GET' && request.url === '/api/health';

    response.writeHead(healthy ? 200 : 404, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(JSON.stringify(healthy ? { status: 'ok' } : { error: 'Not found' }));
  });
}
