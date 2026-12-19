import { z } from "zod";

import { apiGet } from "./client";

/** One shown review on the product page (Phase 8c), with who wrote it as "Aarav S." and whether they have a photo. */
export const reviewSchema = z.object({
  id: z.string(),
  stars: z.number().int().min(1).max(5),
  body: z.string(),
  /** Who wrote it, "Aarav S.", or "" when their name is not known. */
  name: z.string().catch(""),
  /** They have a photo, at /api/reviews/{id}/avatar. */
  avatar: z.boolean().catch(false),
  /** The NORAVÉ picture the writer chose for their account ("set:hat"), "" for none. */
  picture: z.string().catch(""),
  /** Written from an order the writer kept; false for a review from the piece's page (anyone may review). Older answers had only buyers. */
  verified: z.boolean().catch(true),
  /** The size the buyer kept, "" for a piece without sizes or a review that is not a buyer's. */
  size: z.string(),
  /** The day it was written, YYYY-MM-DD. */
  written_on: z.string(),
  /** How many photos it shows, each at /api/reviews/{id}/photos/{n}. */
  photos: z.number().int().min(0).max(3),
  /** Our reply, "" when there is none. */
  reply: z.string(),
});
export type Review = z.infer<typeof reviewSchema>;

/** One page of a piece's reviews; average is null below three reviews. */
export const reviewsPageSchema = z.object({
  count: z.number().int().nonnegative(),
  average: z.number().min(1).max(5).nullable(),
  reviews: z.array(reviewSchema),
  next_cursor: z.string(),
});
export type ReviewsPage = z.infer<typeof reviewsPageSchema>;

const SLUG = /^[a-z0-9-]{1,120}$/;

/** A page of the piece's reviews after the cursor ("" for the first), or null for a slug that cannot be a piece. Throws ApiError. */
export async function getReviews(slug: string, cursor = "", headers?: Record<string, string>): Promise<ReviewsPage | null> {
  if (!SLUG.test(slug)) return null;
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return apiGet(`/v1/products/${slug}/reviews${query}`, reviewsPageSchema, headers);
}

/** Where the page shows the photo of who wrote a review. */
export const reviewAvatarSrc = (id: string) => `/api/reviews/${id}/avatar`;

/** Where the page shows photo n of a review. */
export const reviewPhotoSrc = (id: string, n: number) => `/api/reviews/${id}/photos/${n}`;
