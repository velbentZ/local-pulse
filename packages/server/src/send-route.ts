import type { IncomingMessage, ServerResponse } from 'node:http';
import { materializeRequest, sendRequestSchema } from '@localpulse/shared';
import { diagnoseFailure } from './diagnosis.js';
import type { DiagnosisConfig } from './diagnosis.js';
import { ApiBodyError, readJson, reply } from './api-response.js';
import { HttpRunError, runHttpRequest } from './http-runner.js';
import { singleHeader } from './local-access.js';
import type { EnvironmentStore } from './workspace/environments.js';
import type { HistoryStore } from './workspace/history.js';

const runStatus = {
  invalid_request: 400, request_too_large: 413, response_too_large: 502,
  timeout: 504, upstream_failed: 502, aborted: 502,
} as const;

export async function sendRequest(
  request: IncomingMessage, response: ServerResponse, environments: EnvironmentStore, history: HistoryStore,
  diagnosisConfig?: DiagnosisConfig,
) {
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
      const { environment } = validated.data;
      const variables = environment === undefined ? undefined : await environments.resolve(environment);
      wire = materializeRequest(validated.data.request, variables);
    } catch {
      reply(response, 400, { error: 'Could not materialize the request' });
      return;
    }
    const result = await runHttpRequest(wire, { timeoutMs: validated.data.timeoutMs, signal: controller.signal });
    let historyRecorded: false | undefined;
    try {
      await history.append(result);
    } catch {
      // The upstream already ran, so a history failure is part of the result.
      historyRecorded = false;
    }
    const diagnosis = validated.data.diagnose === true
      ? await diagnoseFailure(diagnosisConfig, wire.method, result.status, controller.signal)
      : undefined;
    reply(response, 200, {
      ...result, ...(historyRecorded === false ? { historyRecorded } : {}), ...(diagnosis ? { diagnosis } : {}),
    });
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
