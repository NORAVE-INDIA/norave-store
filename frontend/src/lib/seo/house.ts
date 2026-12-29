import { loadHome } from "@/lib/api/pages-load";
import { loadProduct } from "@/lib/api/products-load";
import { loadSite } from "@/lib/api/site";

import { type ShareImage, shareImages } from "./meta";

/**
 * The picture a page with none of its own shows when its link is shared (home, shop, contact, About): the piece the
 * home page shows large, else the home page's first photo. Both are chosen in Mission Control.
 * Nothing while the store is closed, so a shared link never shows what the closed page keeps back.
 */
export async function houseShare(): Promise<ShareImage[]> {
  const [site, home] = await Promise.all([loadSite(), loadHome()]);
  if (site.state !== "ready" || ["coming_soon", "maintenance"].includes(site.site.mode.state)) return [];
  const featured = home.find((s) => s.type === "featured");
  const piece = featured ? await loadProduct(featured.product_slug) : null;
  if (piece?.state === "ready" && piece.product.images.length > 0) return shareImages(piece.product.images);
  const photo = home.find((s) => (s.type === "photo" || s.type === "door") && s.image);
  return photo && "image" in photo ? [{ url: photo.image, ...(photo.alt ? { alt: photo.alt } : {}) }] : [];
}
