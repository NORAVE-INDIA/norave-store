import type { ProductImage } from "@/lib/api/products";

/**
 * The store's own address for a photo from the media host (the /media route passes it through), so code on the page
 * that reads its pixels, like the colours behind a piece, may use it. Anything not from the media host gives null.
 */
export function throughStore(src: string): string | null {
  if (src.startsWith("/media/")) return src;
  const base = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? "").trim().replace(/\/+$/, "");
  if (!base || !src.startsWith(`${base}/`)) return null;
  const key = src.slice(base.length + 1);
  return key.includes("..") ? null : `/media/${key}`;
}

/** The smallest file of a photo at the store's own address. */
export function ownCopy(image: ProductImage): string {
  const { src } = image.sources[0];
  return throughStore(src) ?? src;
}
