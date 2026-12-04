import { connection } from "next/server";

import { getProduct, listProducts, type Product } from "@/lib/api/products";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { feedXml } from "@/lib/seo/feed";
import { collectSlugs } from "@/lib/seo/sitemap";

/**
 * The product feed Google Merchant Center fetches once a day (its address is set in Merchant Center). Built on each
 * fetch from what Mission Control published. Gone (404) while the owner switches it off or the store is closed.
 */
export async function GET() {
  await connection();
  const site = await loadSite();
  if (site.state !== "ready") return new Response("The feed cannot be built just now.", { status: 503, headers: { "Retry-After": "600" } });
  if (site.site.seo.feed_off || site.site.mode.state !== "open") return new Response("Not found", { status: 404 });
  // Google needs a brand on every item; without one the feed waits rather than being refused whole.
  if (!site.site.brand.name.trim()) return new Response("The brand has no name yet.", { status: 503, headers: { "Retry-After": "3600" } });
  const slugs = await collectSlugs((cursor) => listProducts({ cursor, limit: 48 }));
  // shortcut: one read per product, six at a time, fine for tens of products; move to one feed endpoint on the store
  // API past a few hundred. A product that fails to load is left out of this fetch, never the whole feed.
  const products: Product[] = [];
  for (let i = 0; i < slugs.length; i += 6) {
    const got = await Promise.all(slugs.slice(i, i + 6).map((s) => getProduct(s).catch(() => null)));
    products.push(...got.filter((p) => p !== null));
  }
  return new Response(feedXml(products, { siteUrl: env.NEXT_PUBLIC_SITE_URL, brand: site.site.brand.name }), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}
