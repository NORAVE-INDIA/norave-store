import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { apiGet } from "./client";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// An odd count only leaves delivery out of the product data; the dates above still show.
const days = z.number().int().min(0).max(60).optional().catch(undefined);
const arrivalSchema = z.object({
  arrive_from: day,
  arrive_by: day,
  handling_min: days,
  handling_max: days,
  transit_min: days,
  transit_max: days,
});
/** When a Ready to ship piece bought now arrives, as YYYY-MM-DD days in IST, and the working days behind them (U2). */
export type Arrival = z.infer<typeof arrivalSchema>;

/**
 * The arrival days for the product page, kept five minutes (they move once a day, at midnight IST). Null when the
 * store cannot say, so the page shows nothing rather than a guess. A failure is never kept.
 */
export async function loadArrival(): Promise<Arrival | null> {
  "use cache";
  cacheTag("delivery");
  try {
    const arrival = await apiGet("/v1/delivery", arrivalSchema);
    cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
    return arrival;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return null;
  }
}
