import { z } from "zod";

/**
 * A Pre-order product's batch (S8c): how many of its pieces are reserved, the last day of reservations and the day
 * it is dispatched by. state is taking (reservations open), full or closed.
 */
export const batchSchema = z.object({
  label: z.string(),
  pieces: z.number().int().positive(),
  reserved: z.number().int().nonnegative(),
  go_ahead: z.number().int().positive(),
  closes_on: z.string(),
  dispatch_by: z.string(),
  new_date: z.boolean(),
  state: z.enum(["taking", "full", "closed"]).catch("closed"),
});
export type Batch = z.infer<typeof batchSchema>;

export const batchReplySchema = z.object({ batch: batchSchema.nullable().catch(null) });
