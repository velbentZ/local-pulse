import { z } from 'zod';

export const maxHistoryEntries = 100;

const entry = z.strictObject({
  id: z.uuid(),
  at: z.iso.datetime(),
  status: z.number().int().min(100).max(999),
  elapsedMs: z.number().nonnegative(),
  sizeBytes: z.number().int().nonnegative(),
});

export const historySchema = z.strictObject({
  entries: z.array(entry).max(maxHistoryEntries),
});

export type HistoryEntry = z.infer<typeof entry>;
export type RequestHistory = z.infer<typeof historySchema>;
