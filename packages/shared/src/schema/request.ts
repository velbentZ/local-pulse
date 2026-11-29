import { z } from 'zod';
import { documentFields, nonBlank } from './document.js';

export const requestRowSchema = z.strictObject({
  key: z.string(),
  value: z.string(),
  enabled: z.boolean(),
});

export const requestAuthSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({ kind: z.literal('bearer'), token: z.string() }),
  z.strictObject({ kind: z.literal('basic'), username: z.string(), password: z.string() }),
  z.strictObject({
    kind: z.literal('apiKey'),
    in: z.enum(['header', 'query']),
    name: nonBlank,
    value: z.string(),
  }),
]);

export const requestBodySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({ kind: z.literal('json'), text: z.string() }),
  z.strictObject({ kind: z.literal('form'), fields: z.array(requestRowSchema) }),
  z.strictObject({ kind: z.literal('raw'), text: z.string(), contentType: nonBlank.optional() }),
]);

export const requestSchema = z.strictObject({
  ...documentFields,
  method: z.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/, 'Expected an HTTP method token'),
  url: nonBlank,
  query: z.array(requestRowSchema),
  headers: z.array(requestRowSchema),
  auth: requestAuthSchema,
  body: requestBodySchema,
});

export type RequestDocument = z.infer<typeof requestSchema>;
export type RequestRow = z.infer<typeof requestRowSchema>;
export type RequestAuth = z.infer<typeof requestAuthSchema>;
export type RequestBody = z.infer<typeof requestBodySchema>;
