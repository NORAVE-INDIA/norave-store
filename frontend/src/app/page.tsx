import type { Metadata } from "next";

import { ClothingRail } from "@/components/sections/clothing-rail/clothing-rail";
import { TrendingRail } from "@/components/sections/trending-rail/trending-rail";
import { JsonLd } from "@/components/shared/json-ld";
import { Ticker } from "@/components/shared/ticker";
import { FeaturedProduct } from "@/features/home/featured-product";
import { HomeIntro } from "@/features/home/home-intro";
import { ProductGrid } from "@/features/products/product-grid";
import { env } from "@/lib/env";
import { loadSite } from "@/lib/api/site";
import { homeJsonLd } from "@/lib/seo/json-ld";
import { loadProducts } from "@/lib/api/products-load";
import { loadTrending } from "@/lib/api/trending";

// Set per page: a canonical in the layout would be inherited by every route.
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const [result, products, trending] = await Promise.all([loadSite(), loadProducts(), loadTrending()]);
  if (result.state !== "ready") return null; // the shell shows the right message
  const [first, ...rest] = products;
  return (
    <>
      <JsonLd data={homeJsonLd(result.site, env.NEXT_PUBLIC_SITE_URL)} />
      <HomeIntro home={result.site.home} />
      <Ticker items={products.map((p) => p.name)} />
      {first ? <FeaturedProduct card={first} /> : null}
      <ProductGrid products={first?.image ? rest : products} />
      {/* Mission Control switches the rail on or off and picks its style: the 3D hanging rail or the clothing rail. */}
      {trending?.enabled && trending.items.length > 0 ? trending.style === "clothing" ? <ClothingRail rail={trending} /> : <TrendingRail rail={trending} /> : null}
    </>
  );
}
