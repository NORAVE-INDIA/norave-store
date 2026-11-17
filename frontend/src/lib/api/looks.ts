import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { apiGet } from "./client";
import { lookSchema as productLookSchema, pieceSchema } from "./products";

/** A product tagged on a look: its name, price and first photo, and the pin place (0 to 1 across and down). */
export const lookPieceSchema = pieceSchema;
export type LookPiece = z.infer<typeof lookPieceSchema>;

/** One look of the lookbook as GET /v1/looks sends it: an id, a title (may be empty), the photo and its pins. */
export const lookSchema = productLookSchema.extend({ id: z.string().min(1) });
export type Look = z.infer<typeof lookSchema>;

const looksSchema = z.object({ looks: z.array(lookSchema) });

/**
 * Every visible look in runway order, cached for 30 seconds like the API and tagged so a change in Mission Control
 * clears it. A failure is never kept and the page simply shows no lookbook (an empty list).
 */
export async function getLooks(): Promise<Look[]> {
  "use cache";
  cacheTag("looks", "products");
  try {
    const { looks } = await apiGet("/v1/looks", looksSchema);
    cacheLife({ stale: 30, revalidate: 30, expire: 600 });
    return looks;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return [];
  }
}
