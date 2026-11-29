import { z } from 'zod';
import { variableNamePattern } from '../variable-name.js';
import { documentFields, nonBlank } from './document.js';

const variableName = z.string().regex(new RegExp(`^${variableNamePattern.source}$`), 'Invalid variable name');
const secretReference = z.strictObject({ secret: nonBlank });
const variable = z.union([z.string(), secretReference]);

const variables = z.preprocess((value, ctx) => {
  // Zod drops this key when it copies a record; surface the invalid input instead.
  if (typeof value === 'object' && value !== null && Object.hasOwn(value, '__proto__')) {
    ctx.addIssue({ code: 'custom', path: ['__proto__'], message: 'Reserved variable name' });
  }
  return value;
}, z.record(variableName, variable));

export const environmentSchema = z.strictObject({
  ...documentFields,
  variables,
});

export type EnvironmentDocument = z.infer<typeof environmentSchema>;
export type EnvironmentVariable = z.infer<typeof variable>;
