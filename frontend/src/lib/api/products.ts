import { z } from "zod";

import { ApiError, apiGet } from "./client";

export const stockSchema = z.enum(["in_stock", "low", "sold_out"]);
export type Stock = z.infer<typeof stockSchema>;

export const imageSchema = z.object({
  alt: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  // Ascending width.
  sources: z.array(z.object({ width: z.number().int().positive(), src: z.url() })).min(1),
});
export type ProductImage = z.infer<typeof imageSchema>;

export const cardSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  price_paise: z.number().int().nonnegative(),
  mrp_paise: z.number().int().positive().nullable(),
  image: imageSchema.nullable(),
  hover_image: imageSchema.nullable(),
  stock: stockSchema,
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

/** One look of the lookbook: a photo and the pieces tagged on it. Older data has no id or title. */
export const lookSchema = z.object({
  id: z.string().default(""),
  title: z.string().default(""),
  image: imageSchema,
  pieces: z.array(pieceSchema),
});
export type Look = z.infer<typeof lookSchema>;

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
  variants: z.array(variantSchema),
  price_paise: z.number().int().nonnegative(),
  mrp_paise: z.number().int().positive().nullable(),
  stock: stockSchema,
});
export type Product = z.infer<typeof productSchema>;

export const productListSchema = z.object({ products: z.array(cardSchema), next_cursor: z.string() });
export const productDetailSchema = z.object({ product: productSchema });

const SLUG = /^[a-z0-9-]{1,120}$/;

/** One page of live products: the first 24, or the page after the cursor. Throws ApiError on any failure. */
export async function listProducts(opts: { cursor?: string; limit?: number } = {}): Promise<z.infer<typeof productListSchema>> {
  const q = new URLSearchParams({ limit: String(opts.limit ?? 24) });
  if (opts.cursor) q.set("cursor", opts.cursor);
  return apiGet(`/v1/products?${q}`, productListSchema);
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
