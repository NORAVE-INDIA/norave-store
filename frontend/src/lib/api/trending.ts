import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { apiGet } from "./client";
import { cardSchema } from "./products";

/** One piece on the trending rail: its card and the sizes on sale. */
export const trendingItemSchema = cardSchema.extend({ sizes: z.array(z.string()).default([]) });
export type TrendingItem = z.infer<typeof trendingItemSchema>;

/** The rail as Mission Control set it. Items is empty while it is switched off. */
export const trendingSchema = z.object({
  enabled: z.boolean(),
  eyebrow: z.string(),
  heading: z.string(),
  items: z.array(trendingItemSchema),
});
export type Trending = z.infer<typeof trendingSchema>;

/**
 * The trending rail for the home page, cached for 30 seconds like the API and
 * tagged so a star in Mission Control clears it. A failure is never kept and
 * the home page simply shows no rail.
 */
export async function loadTrending(): Promise<Trending | null> {
  "use cache";
  cacheTag("trending", "products");
  try {
    const rail = await apiGet("/v1/trending", trendingSchema);
    cacheLife({ stale: 30, revalidate: 30, expire: 600 });
    return rail;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return null;
  }
}
