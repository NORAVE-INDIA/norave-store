import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { askSide, type Side } from "@/lib/side/side";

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
 * clears it. A failure is never kept and the page simply shows no lookbook (an empty list). Without a side it is the runway: the men's cut-outs only.
 */
export async function getLooks(side?: Side): Promise<Look[]> {
  "use cache";
  cacheTag("looks", "products");
  try {
    const { looks } = await apiGet(askSide("/v1/looks", side), looksSchema);
    cacheLife({ stale: 30, revalidate: 30, expire: 600 });
    return looks;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return [];
  }
}
