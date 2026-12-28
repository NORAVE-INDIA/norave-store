import { cacheLife, cacheTag } from "next/cache";

import { getProduct, getProductCutout, listProducts, type Product, type ProductCard, type ProductCutout } from "./products";

/** Cached for 30 seconds like the API. A failure is never kept, and the home page simply shows no products. */
export async function loadProducts(): Promise<ProductCard[]> {
  "use cache";
  cacheTag("products");
  try {
    const { products } = await listProducts();
    cacheLife({ stale: 30, revalidate: 30, expire: 600 });
    return products;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return [];
  }
}

export type ProductResult = { state: "ready"; product: Product } | { state: "missing" } | { state: "unavailable" };

/** One product for its page: found, truly missing (404), or the service is down (never cached). */
export async function loadProduct(slug: string): Promise<ProductResult> {
  "use cache";
  cacheTag("products");
  try {
    const product = await getProduct(slug);
    cacheLife({ stale: 30, revalidate: 30, expire: 600 });
    return product ? { state: "ready", product } : { state: "missing" };
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return { state: "unavailable" };
  }
}

/** The see-through picture of the piece in the season's window. Any trouble is none, so the house hat stands there. */
export async function loadCutout(slug: string): Promise<ProductCutout | null> {
  "use cache";
  cacheTag("products");
  try {
    const cutout = await getProductCutout(slug);
    cacheLife({ stale: 30, revalidate: 30, expire: 600 });
    return cutout;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return null;
  }
}
