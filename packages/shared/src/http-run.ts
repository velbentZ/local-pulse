import { z } from 'zod';
import type { HeaderPair } from './materialize.js';
import { requestSchema } from './schema/request.js';

export const maxHttpTimeoutMs = 60_000;

export const sendRequestSchema = z.strictObject({
  request: requestSchema,
  environment: z.string().max(80).optional(),
  diagnose: z.boolean().optional(),
  timeoutMs: z.number().int().min(1).max(maxHttpTimeoutMs).optional(),
});

export type SendRequest = z.infer<typeof sendRequestSchema>;

export interface HttpRunResult {
  status: number;
  statusText: string;
  headers: HeaderPair[];
  elapsedMs: number;
  sizeBytes: number;
  body: string;
  bodyEncoding: 'utf8' | 'base64';
}

export type DiagnosisResult =
  | { kind: 'advice'; text: string }
  | { kind: 'not_configured' | 'unavailable' };

export interface SendResult extends HttpRunResult {
  historyRecorded?: false;
  diagnosis?: DiagnosisResult;
}
