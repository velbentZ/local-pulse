import { z } from 'zod';
import type { HeaderPair } from './materialize.js';
import { requestSchema } from './schema/request.js';

export const maxHttpTimeoutMs = 60_000;

export const sendRequestSchema = z.strictObject({
  request: requestSchema,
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
