import { z } from "zod";

import { askSide, type Side } from "@/lib/side/side";

import { ApiError, apiGet } from "./client";
import { cardSchema, collectionLinkSchema, imageSchema, sellStateSchema } from "./products";

export { collectionLinkSchema, type CollectionLink } from "./products";

/** Text Mission Control may leave unset. */
const text = z
  .string()
  .nullish()
  .transform((v) => v ?? "");

/** A cover that does not parse is left out, so one bad picture never takes the page down. */
const cover = imageSchema.nullable().catch(null);

export const collectionCardSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  description: text,
  cover,
  count: z.number().int().nonnegative(),
});
export type CollectionCard = z.infer<typeof collectionCardSchema>;

export const collectionListSchema = z.object({ collections: z.array(collectionCardSchema) });

export const collectionSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  description: text,
  seo_title: text,
  seo_description: text,
  cover,
  // True while nothing in the collection can be reserved or bought, so the collection has its own Notify me list.
  can_join: z.boolean().catch(false).default(false),
});
export type Collection = z.infer<typeof collectionSchema>;

/** One page of a collection: the collection, its products after the shopper's filters, and every size and colour in it. */
export const collectionPageSchema = z.object({
  collection: collectionSchema,
  products: z.array(cardSchema),
  next_cursor: z.string(),
  total: z.number().int().nonnegative(),
  sizes: z.array(z.string()).default([]),
  colours: z.array(z.string()).default([]),
  // The lowest and highest starting price, the sell states and the "% off or more" steps, all for the whole list.
  price_min_paise: z.number().int().nonnegative().catch(0).default(0),
  price_max_paise: z.number().int().nonnegative().catch(0).default(0),
  states: z.array(sellStateSchema).catch([]).default([]),
  discounts: z.array(z.number().int().positive()).catch([]).default([]),
  // How many of its pieces are only on the other side of the store.
  other_side: z.number().int().nonnegative().catch(0).default(0),
});
export type CollectionPage = z.infer<typeof collectionPageSchema>;

/** The next cards of a collection page, as the store's own /api/collections route answers them. */
export const morePageSchema = z.object({
  products: z.array(cardSchema),
  next_cursor: z.string(),
  total: z.number().int().nonnegative(),
});
export type MorePage = z.infer<typeof morePageSchema>;

/** The parts of a long search a shopper may take away, by the names the store API uses. */
export const SEARCH_PARTS = ["collections", "colours", "sizes", "price", "offers", "ready", "occasion", "sort", "words"] as const;
export type SearchPart = (typeof SEARCH_PARTS)[number];
export const isSearchPart = (v: string): v is SearchPart => (SEARCH_PARTS as readonly string[]).includes(v);

/** What a long search was read as (owner, 10 Dec 2026): by Groq or the store's own rules, and what was let go. */
const understoodSchema = z.object({
  by: z.enum(["ai", "words"]),
  words: z.array(z.string()).default([]),
  collections: z.array(collectionLinkSchema).default([]),
  colours: z.array(z.string()).default([]),
  sizes: z.array(z.string()).default([]),
  min_price_paise: z.number().int().nullable().default(null),
  max_price_paise: z.number().int().nullable().default(null),
  offers: z.boolean().default(false),
  ready: z.boolean().default(false),
  occasion: z.string().default(""),
  sort: z.string().default(""),
  dropped: z.array(z.string()).default([]),
});
export type Understood = z.infer<typeof understoodSchema>;

/** A Journal story that matches a search: its cover, title and day. */
const storyHitSchema = z.object({ slug: z.string().min(1), title: z.string().min(1), image: z.string().min(1), focus: text, date: z.string() });
export type StoryHit = z.infer<typeof storyHitSchema>;

export const searchSchema = z.object({
  query: z.string(),
  products: z.array(cardSchema).default([]),
  collections: z.array(collectionLinkSchema).default([]),
  total: z.number().int().nonnegative(),
  // Added by the website (features/search/search-all.ts), not the API.
  stories: z.array(storyHitSchema).catch([]).default([]),
  // The words the answer is for when the shopper's own found nothing: a slip mended, or the store's name for a piece.
  corrected: text,
  // The side it was read for ("boots for women" is hers wherever it was asked), and the other side's pieces that match.
  for: z.enum(["men", "women"]).nullish().catch(null),
  other_side: z.number().int().nonnegative().catch(0).default(0),
  other_products: z.array(cardSchema).catch([]).default([]),
  understood: understoodSchema.optional(),
});
export type SearchResult = z.infer<typeof searchSchema>;

const SLUG = /^[a-z0-9-]{1,120}$/;

/** Every live collection in the owner's order, with one side's cover and count when a side is named. Throws ApiError on failure. */
export async function listCollections(side?: Side): Promise<CollectionCard[]> {
  return (await apiGet(askSide("/v1/collections", side), collectionListSchema)).collections;
}

/** One page of the shop: every live piece, with the same picks as a collection page. */
export async function getShop(query: string, side?: Side, headers?: Record<string, string>): Promise<CollectionPage> {
  return apiGet(askSide(`/v1/shop${query ? `?${query}` : ""}`, side), collectionPageSchema, headers);
}

/** One page of a live collection for a query string from queryString, or null when it does not exist. */

export async function getCollection(slug: string, query: string, side?: Side, headers?: Record<string, string>): Promise<CollectionPage | null> {
  if (!SLUG.test(slug)) return null;
  try {
    return await apiGet(askSide(`/v1/collections/${slug}${query ? `?${query}` : ""}`, side), collectionPageSchema, headers);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

type SearchOptions = { side?: Side; headers?: Record<string, string>; offers?: boolean; ai?: boolean; drop?: SearchPart[] };

/**
 * Live products and collections for the words, in any order and with slips mended; with offers, only the pieces on
 * sale. A search of three words or more is read into filters: ai says the search was sent, never typed, so Groq may
 * read it and Mission Control's log keeps it, and drop takes away parts the shopper closed. Throws ApiError on failure.
 */
export async function searchStore(q: string, limit: number, { side, headers, offers = false, ai = false, drop = [] }: SearchOptions = {}): Promise<SearchResult> {
  const params = new URLSearchParams({ q, limit: String(limit) });
  if (offers) params.set("offers", "1");
  if (ai) params.set("ai", "1");
  for (const part of drop) params.append("drop", part);
  return apiGet(askSide(`/v1/search?${params}`, side), searchSchema, headers);
}
