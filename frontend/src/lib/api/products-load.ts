import { cacheLife, cacheTag } from "next/cache";

import { getProduct, listProducts, type Product, type ProductCard } from "./products";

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
