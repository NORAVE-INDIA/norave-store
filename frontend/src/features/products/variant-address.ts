import type { ProductVariant } from "@/lib/api/products";

/** The size to show first: the one named in the page address when the product has it, sold out or not, else the first in stock. */
export function startVariant(variants: ProductVariant[], size?: string, colour?: string): string | null {
  const wanted = size ? variants.find((v) => v.size === size && (!colour || v.colour === colour)) : undefined;
  return (wanted ?? variants.find((v) => v.stock !== "sold_out"))?.id ?? null;
}

/** This page's address with the chosen size and colour in it, so a shared link opens on the same choice. */
export function addressWith(href: string, v: Pick<ProductVariant, "size" | "colour">): string {
  const url = new URL(href);
  if (v.size) url.searchParams.set("size", v.size);
  else url.searchParams.delete("size");
  if (v.colour) url.searchParams.set("colour", v.colour);
  else url.searchParams.delete("colour");
  return `${url.pathname}${url.search}${url.hash}`;
}
