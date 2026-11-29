import type { IncomingMessage, ServerResponse } from 'node:http';
import { materializeRequest, sendRequestSchema } from '@localpulse/shared';
import { ApiBodyError, readJson, reply } from './api-response.js';
import { HttpRunError, runHttpRequest } from './http-runner.js';
import { singleHeader } from './local-access.js';

const runStatus = {
  invalid_request: 400, request_too_large: 413, response_too_large: 502,
  timeout: 504, upstream_failed: 502, aborted: 502,
} as const;

export async function sendRequest(request: IncomingMessage, response: ServerResponse) {
  const type = singleHeader(request, 'content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (type !== 'application/json') {
    reply(response, 415, { error: 'Expected application/json' }, true);
    return;
  }
  const controller = new AbortController();
  response.once('close', () => controller.abort());
  try {
    const validated = sendRequestSchema.safeParse(await readJson(request));
    if (!validated.success) {
      reply(response, 400, { error: 'Invalid send request document' });
      return;
    }
    let wire;
    try {
      wire = materializeRequest(validated.data.request);
    } catch {
      reply(response, 400, { error: 'Could not materialize the request' });
      return;
    }
    const result = await runHttpRequest(wire, { timeoutMs: validated.data.timeoutMs, signal: controller.signal });
    reply(response, 200, result);
  } catch (error: unknown) {
    if (error instanceof HttpRunError) {
      reply(response, runStatus[error.code], { error: error.message, code: error.code });
    } else if (error instanceof ApiBodyError) {
      reply(response, error.status, { error: error.message }, error.status === 413);
    } else {
      reply(response, 500, { error: 'Could not process the request' }, true);
    }
  }
}
