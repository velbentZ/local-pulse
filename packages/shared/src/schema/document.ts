import { z } from 'zod';

export const documentVersion = 1 as const;

export const nonBlank = z.string().refine((value) => value.trim().length > 0, {
  message: 'Expected non-blank text',
});

export const documentFields = {
  version: z.literal(documentVersion),
  name: nonBlank,
};
