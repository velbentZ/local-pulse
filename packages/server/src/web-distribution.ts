import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { reply } from './api-response.js';

export function selectWebFile(url: string | undefined) {
  const path = url?.split('?', 1)[0];
  if (path === '/') return { file: 'index.html', type: 'text/html; charset=utf-8' };
  const asset = /^\/assets\/([\w-]+\.(js|css))$/.exec(path ?? '');
  if (!asset) return;
  return {
    file: 'assets/' + asset[1],
    type: asset[2] === 'js' ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8',
  };
}

export async function serveWeb(
  request: IncomingMessage, response: ServerResponse, root: string,
  entry: NonNullable<ReturnType<typeof selectWebFile>>,
) {
  try {
    const canonicalRoot = await realpath(root);
    const file = join(canonicalRoot, entry.file);
    if (await realpath(file) === file) {
      const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await handle.stat();
        if (info.isFile()) {
          if (response.destroyed) return;
          response.writeHead(200, {
            'content-type': entry.type,
            'content-length': info.size,
            'cache-control': 'no-cache',
            'x-content-type-options': 'nosniff',
            'cross-origin-resource-policy': 'same-origin',
          });
          if (request.method === 'HEAD') response.end();
          else await pipeline(handle.createReadStream({ autoClose: false }), response);
          return;
        }
      } finally {
        await handle.close();
      }
    }
  } catch (error) {
    if (response.headersSent || response.destroyed) {
      response.destroy();
      return;
    }
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT' && code !== 'ENOTDIR' && code !== 'ELOOP') {
      reply(response, 500, { error: 'Could not read web build' });
      return;
    }
  }
  reply(response, 404, { error: 'Not found' });
}
