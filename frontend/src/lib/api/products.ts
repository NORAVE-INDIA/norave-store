import { z } from "zod";

import { batchSchema } from "./batch";
import { ApiError, apiGet } from "./client";

export const stockSchema = z.enum(["in_stock", "low", "sold_out"]);
export type Stock = z.infer<typeof stockSchema>;

/** How a product is sold: Notify me (not open yet), Pre-order, or Ready to ship. Anything else is Notify me. */
export const sellStateSchema = z.enum(["notify", "preorder", "ready"]).catch("notify").default("notify");
export type SellState = z.infer<typeof sellStateSchema>;

export const imageSchema = z.object({
  alt: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  // Ascending width.
  sources: z.array(z.object({ width: z.number().int().positive(), src: z.url() })).min(1),
});
export type ProductImage = z.infer<typeof imageSchema>;

/** When a dated sale on this price ends (store issue #2), as an ISO time; missing or null when none runs. */
const offerEndsAt = z.string().nullish();

export const cardSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  price_paise: z.number().int().nonnegative(),
  mrp_paise: z.number().int().positive().nullable(),
  image: imageSchema.nullable(),
  hover_image: imageSchema.nullable(),
  stock: stockSchema,
  sell_state: sellStateSchema,
  offer_ends_at: offerEndsAt,
  /** Who it is made for, in the lists that know the store's two sides. */
  made_for: z.enum(["men", "women", "everyone"]).nullish().catch(null),
  /** When the product last changed; only the product list sends it (for the sitemap). */
  updated_at: z.string().optional(),
});
export type ProductCard = z.infer<typeof cardSchema>;

export const variantSchema = z.object({
  id: z.string().min(1),
  sku: z.string(),
  size: z.string(),
  colour: z.string().nullable(),
  price_paise: z.number().int().nonnegative(),
  mrp_paise: z.number().int().positive().nullable(),
  stock: stockSchema,
  // Only set when stock is low.
  left: z.number().int().nonnegative().nullable(),
  offer_ends_at: offerEndsAt,
});
export type ProductVariant = z.infer<typeof variantSchema>;

/** A pin on a look: a product with its price, and where it sits on the photo (0 to 1 across and down). */
export const pieceSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  price_paise: z.number().int().nonnegative(),
  mrp_paise: z.number().int().positive().nullable(),
  image: imageSchema.nullable(),
  // Older data has no pin place, so a pin falls in the middle of the photo.
  x: z.number().min(0).max(1).default(0.5),
  y: z.number().min(0).max(1).default(0.5),
});
export type LookPiece = z.infer<typeof pieceSchema>;

/** The point of a photo that stays in frame, a CSS object-position. */
const focus = z
  .string()
  .regex(/^\d{1,3}(\.\d+)?% \d{1,3}(\.\d+)?%$/)
  .catch("50% 50%")
  .default("50% 50%");

/**
 * One look of the lookbook: a photo and the pieces tagged on it. Older data has no id or title, and is his cut-out.
 * A `scene` is a whole photo of the women's Lookbook, with a line under its title and closer photos beside it.
 */
export const lookSchema = z.object({
  id: z.string().default(""),
  title: z.string().default(""),
  side: z.enum(["men", "women", "both"]).catch("men").default("men"),
  kind: z.enum(["cut_out", "scene"]).catch("cut_out").default("cut_out"),
  line: z.string().catch("").default(""),
  image: imageSchema,
  focus,
  shots: z.array(z.object({ image: imageSchema, focus, piece: pieceSchema.nullable().catch(null).default(null) })).catch([]).default([]),
  pieces: z.array(pieceSchema),
});
export type Look = z.infer<typeof lookSchema>;

/** A collection a product is in, for its breadcrumb and search results. */
export const collectionLinkSchema = z.object({ slug: z.string().min(1), name: z.string().min(1) });
export type CollectionLink = z.infer<typeof collectionLinkSchema>;

/** A legal fact Mission Control may leave unset; unset or blank is null. */
const fact = z
  .string()
  .nullish()
  .transform((v) => v?.trim() || null);

/** The facts the law asks a listing to show, from the Tax and legal card of the product in Mission Control. */
export const legalSchema = z.object({
  country_of_origin: fact,
  maker_kind: fact,
  maker_name: fact,
  maker_address: fact,
  net_quantity_count: z
    .number()
    .int()
    .nullish()
    .transform((v) => (v && v > 0 ? v : null)),
  net_quantity_unit: fact,
  // "2026-10": the month and year of making or import.
  made_on: fact,
  made_kind: fact,
  care_name: fact,
  care_phone: fact,
  care_email: fact,
});
export type LegalFacts = z.infer<typeof legalSchema>;

export const productSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  // The title and description written for search results in Mission Control; empty when none was written.
  seo_title: z.string().default(""),
  seo_description: z.string().default(""),
  images: z.array(imageSchema),
  // The visible looks this product is tagged in, in runway order. Empty when there are none.
  lookbook: z.array(lookSchema).default([]),
  // The pieces the team picked to wear with this one (U4), in their order. Empty when none.
  pairs: z.array(cardSchema).default([]),
  variants: z.array(variantSchema),
  price_paise: z.number().int().nonnegative(),
  mrp_paise: z.number().int().positive().nullable(),
  offer_ends_at: offerEndsAt,
  stock: stockSchema,
  sell_state: sellStateSchema,
  // The legal facts. Null on older data, or when they do not parse.
  legal: legalSchema.nullable().catch(null).default(null),
  // The live collections holding it, in the owner's order. Empty when none.
  collections: z.array(collectionLinkSchema).catch([]).default([]),
  // The latest batch that has opened (Pre-order). Null when none; the page reads the live count from /api.
  batch: batchSchema.nullable().catch(null).default(null),
  // The facts and the questions with answers written in Mission Control (Phase 2). Empty when none.
  details: z.array(z.object({ label: z.string(), value: z.string() })).catch([]).default([]),
  questions: z.array(z.object({ question: z.string(), answer: z.string() })).catch([]).default([]),
  // A line on how it fits, and the size chart opened from the size picker (Phase 4). Empty and null when none.
  fit_note: z.string().catch("").default(""),
  // Who the piece is for (R4), told to search engines. Null when not known.
  made_for: z.enum(["men", "women", "everyone"]).nullable().catch(null).default(null),
  size_chart: z
    .object({ kind: z.string(), columns: z.array(z.string()), rows: z.array(z.array(z.string())), note: z.string() })
    .nullable()
    .catch(null)
    .default(null),
});
export type Product = z.infer<typeof productSchema>;

export const productListSchema = z.object({ products: z.array(cardSchema), next_cursor: z.string() });
export const productDetailSchema = z.object({ product: productSchema });

const SLUG = /^[a-z0-9-]{1,120}$/;

/** How many live products one page of the list holds unless asked otherwise. */
export const PRODUCTS_PAGE = 24;

/** One page of live products: the first 24, or the page after the cursor. Throws ApiError on any failure. */
export async function listProducts(opts: { cursor?: string; limit?: number } = {}): Promise<z.infer<typeof productListSchema>> {
  const q = new URLSearchParams({ limit: String(opts.limit ?? PRODUCTS_PAGE) });
  if (opts.cursor) q.set("cursor", opts.cursor);
  return apiGet(`/v1/products?${q}`, productListSchema);
}

/** The most pieces Recently viewed reads at once (U3), as the API takes them. */
export const RECENT_MAX = 12;

/** Live pieces by slug as cards, in the order asked, for Recently viewed (U3); a piece gone from the store is left out. */
export async function productsBySlugs(slugs: string[], headers?: Record<string, string>): Promise<ProductCard[]> {
  const asked = slugs.filter((s) => SLUG.test(s)).slice(0, RECENT_MAX);
  if (asked.length === 0) return [];
  return (await apiGet(`/v1/products?slugs=${asked.join(",")}`, productListSchema, headers)).products;
}

const cutoutSchema = z.object({
  name: z.string(),
  image: imageSchema,
  /** How far the picture moves, in percent of its size, so the piece in it is centred and stands on its lowest point. */
  shift_x: z.number(),
  shift_y: z.number(),
});
export type ProductCutout = z.infer<typeof cutoutSchema>;

/** A product's see-through picture for the season's window (W3), or null when it has none or is not on the store. */
export async function getProductCutout(slug: string): Promise<ProductCutout | null> {
  if (!SLUG.test(slug)) return null;
  return (await apiGet(`/v1/products/${slug}/cutout`, z.object({ cutout: cutoutSchema.nullable() }))).cutout;
}

/** One live product, or null when it does not exist. Throws ApiError on other failures. */
export async function getProduct(slug: string): Promise<Product | null> {
  if (!SLUG.test(slug)) return null;
  try {
    return (await apiGet(`/v1/products/${slug}`, productDetailSchema)).product;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
