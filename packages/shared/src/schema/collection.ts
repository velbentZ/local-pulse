import { z } from 'zod';
import { documentFields } from './document.js';

export const collectionSchema = z.strictObject({
  ...documentFields,
  description: z.string().optional(),
});

export type CollectionDocument = z.infer<typeof collectionSchema>;
