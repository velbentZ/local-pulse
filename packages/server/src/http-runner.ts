import { isUtf8 } from 'node:buffer';
import { request as httpRequest } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isHttpToken, maxHttpTimeoutMs, parseHttpUrl, validHeaderValue } from '@localpulse/shared';
import type { HeaderPair, HttpRunResult, MaterializedRequest } from '@localpulse/shared';

type RunErrorCode = 'invalid_request' | 'request_too_large' | 'response_too_large' | 'timeout' | 'upstream_failed' | 'aborted';
const messages: Record<RunErrorCode, string> = {
  invalid_request: 'Invalid or unsupported HTTP request',
  request_too_large: 'Request body exceeds the size limit',
  response_too_large: 'Upstream response exceeds the size limit',
  timeout: 'Upstream request timed out',
  upstream_failed: 'Could not complete the upstream request',
  aborted: 'Request was cancelled',
};

export class HttpRunError extends Error {
  constructor(readonly code: RunErrorCode) {
    super(messages[code]);
  }
}

export interface HttpRunOptions {
  timeoutMs?: number | undefined;
  maxRequestBytes?: number;
  maxResponseBytes?: number;
  signal?: AbortSignal;
}

const bodyLimit = 1024 * 1024;
const headerLimit = 16 * 1024;
const blockedHeaders = new Set([
  'connection', 'expect', 'keep-alive', 'proxy-connection',
  'te', 'trailer', 'transfer-encoding', 'upgrade',
]);

function prepareRequest(request: MaterializedRequest, maxBytes: number) {
  const { method, url: input, body } = request;
  if (!isHttpToken(method) || method.toUpperCase() === 'CONNECT' || input.length > headerLimit) {
    throw new HttpRunError('invalid_request');
  }
  let url: URL;
  try { url = parseHttpUrl(input); } catch { throw new HttpRunError('invalid_request'); }

  const size = body === null ? 0 : Buffer.byteLength(body);
  if (size > maxBytes) throw new HttpRunError('request_too_large');

  let host = false;
  let length = false;
  let encoding = false;
  let headerBytes = 0;
  const headers: string[] = [];
  for (const [key, value] of request.headers) {
    const lower = key.toLowerCase();
    headerBytes += key.length + value.length + 4;
    if (headerBytes > headerLimit || !isHttpToken(key) || !validHeaderValue(value) || blockedHeaders.has(lower)) {
      throw new HttpRunError('invalid_request');
    }
    if (lower === 'host') {
      if (host || !value.trim()) throw new HttpRunError('invalid_request');
      host = true;
    }
    if (lower === 'content-length') {
      if (length || value !== String(size)) throw new HttpRunError('invalid_request');
      length = true;
    }
    if (lower === 'accept-encoding') encoding = true;
    headers.push(key, value);
  }
  if (!host) headers.push('Host', url.host);
  if (!encoding) headers.push('Accept-Encoding', 'identity');
  if (!length && body !== null) headers.push('Content-Length', String(size));

  return { url, method, headers, body };
}

function orderedHeaders(response: IncomingMessage): HeaderPair[] {
  const pairs: HeaderPair[] = [];
  for (let i = 0; i < response.rawHeaders.length; i += 2) {
    pairs.push([response.rawHeaders[i]!, response.rawHeaders[i + 1]!]);
  }
  return pairs;
}

export async function runHttpRequest(input: MaterializedRequest, options: HttpRunOptions = {}): Promise<HttpRunResult> {
  const { timeoutMs = 10_000, maxRequestBytes = bodyLimit, maxResponseBytes = 4 * bodyLimit, signal } = options;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > maxHttpTimeoutMs ||
      !Number.isSafeInteger(maxRequestBytes) || maxRequestBytes < 0 ||
      !Number.isSafeInteger(maxResponseBytes) || maxResponseBytes < 0) {
    throw new HttpRunError('invalid_request');
  }
  if (signal?.aborted) throw new HttpRunError('aborted');
  const { url, method, headers, body } = prepareRequest(input, maxRequestBytes);
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const start = performance.now();

  return new Promise<HttpRunResult>((resolve, reject) => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outgoing = request(url, { method, headers, agent: false, maxHeaderSize: headerLimit });
    function cleanup() {
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    function fail(error: HttpRunError) {
      if (finished) return;
      cleanup();
      outgoing.destroy();
      reject(error);
    }
    function abort() { fail(new HttpRunError('aborted')); }
    function upstreamFailed() { fail(new HttpRunError('upstream_failed')); }

    outgoing.on('error', upstreamFailed);
    outgoing.on('upgrade', (_response, socket) => {
      socket.destroy();
      upstreamFailed();
    });
    outgoing.on('response', (response) => {
      response.on('error', upstreamFailed);
      response.on('aborted', upstreamFailed);
      const chunks: Buffer[] = [];
      let sizeBytes = 0;
      response.on('data', (chunk: Buffer) => {
        if (finished) return;
        sizeBytes += chunk.length;
        if (sizeBytes > maxResponseBytes) {
          fail(new HttpRunError('response_too_large'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => {
        if (finished) return;
        cleanup();
        const bytes = Buffer.concat(chunks, sizeBytes);
        const encoding = response.headers['content-encoding']?.trim().toLowerCase();
        const bodyEncoding = sizeBytes === 0 || ((!encoding || encoding === 'identity') && isUtf8(bytes)) ? 'utf8' : 'base64';
        resolve({
          status: response.statusCode!,
          statusText: response.statusMessage ?? '',
          headers: orderedHeaders(response),
          elapsedMs: performance.now() - start,
          sizeBytes,
          body: bytes.toString(bodyEncoding),
          bodyEncoding,
        });
      });
    });

    timer = setTimeout(() => fail(new HttpRunError('timeout')), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    outgoing.end(body ?? undefined, 'utf8');
  });
}
