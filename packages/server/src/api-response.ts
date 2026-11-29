import type { IncomingMessage, ServerResponse } from 'node:http';

const maxEnvelopeBytes = 2 * 1024 * 1024;
export class ApiBodyError extends Error {
  constructor(readonly status: 400 | 413 | 415) {
    super({
      400: 'Invalid JSON input', 413: 'JSON input exceeds the size limit', 415: 'Expected application/json',
    }[status]);
  }
}

export async function readJson(request: IncomingMessage): Promise<unknown> {
  if (Number(request.headers['content-length']) > maxEnvelopeBytes) throw new ApiBodyError(413);
  const chunks: Buffer[] = [];
  let size = 0;
  // The caller can send a 413 and close the connection without draining the upload.
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > maxEnvelopeBytes) throw new ApiBodyError(413);
    chunks.push(bytes);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size)));
  } catch {
    throw new ApiBodyError(400);
  }
}

export function reply(response: ServerResponse, status: number, data: object, close = false) {
  if (response.destroyed) return;
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin',
    ...(close ? { connection: 'close' } : {}),
  });
  response.end(JSON.stringify(data));
}
