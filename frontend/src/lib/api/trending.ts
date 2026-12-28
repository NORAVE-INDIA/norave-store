import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { askSide, type Side } from "@/lib/side/side";

import { apiGet } from "./client";
import { cardSchema, imageSchema } from "./products";

/**
 * How a piece hangs on the clothing rail: from a shoulder hanger (clothes) or a leather strap (anything else), as
 * its see-through cut-outs. No front hangs the normal photo in a leather frame.
 */
export const railCutoutsSchema = z.object({
  hang: z.enum(["hanger", "strap", "photo"]).catch("strap"),
  front: imageSchema.nullable(),
  back: imageSchema.nullable(),
  side: imageSchema.nullable(),
  /** A real 3D model (one GLB file), shown instead of the cut-outs. Its credit must be shown with it. */
  model: z.object({ url: z.string(), credit: z.string().default("") }).nullable().catch(null).default(null),
});
export type RailCutouts = z.infer<typeof railCutoutsSchema>;

/** One piece on the trending rail: its card, the sizes on sale and its clothing rail cut-outs. */
export const trendingItemSchema = cardSchema.extend({
  sizes: z.array(z.string()).default([]),
  rail: railCutoutsSchema.nullable().catch(null).default(null),
});
export type TrendingItem = z.infer<typeof trendingItemSchema>;

/** The rail as Mission Control set it. Items is empty while it is switched off. */
export const trendingSchema = z.object({
  enabled: z.boolean(),
  eyebrow: z.string(),
  heading: z.string(),
  /** Which rail Mission Control chose: the 3D hanging rail or the clothing rail. */
  style: z.enum(["hanging", "clothing"]).catch("hanging").default("hanging"),
  items: z.array(trendingItemSchema),
});
export type Trending = z.infer<typeof trendingSchema>;

/**
 * The trending rail for the home page, cached for 30 seconds like the API and
 * tagged so a star in Mission Control clears it. A failure is never kept and
 * the home page simply shows no rail. Her side has a rail of its own; without a side it is his.
 */
export async function loadTrending(side?: Side): Promise<Trending | null> {
  "use cache";
  cacheTag("trending", "products");
  try {
    const rail = await apiGet(askSide("/v1/trending", side), trendingSchema);
    cacheLife({ stale: 30, revalidate: 30, expire: 600 });
    return rail;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return null;
  }
}
