import { TrendingRail } from "@/components/sections/trending-rail/trending-rail";
import { Ticker } from "@/components/shared/ticker";
import { FeaturedProduct } from "@/features/home/featured-product";
import { HomeIntro } from "@/features/home/home-intro";
import { ProductGrid } from "@/features/products/product-grid";
import { loadSite } from "@/lib/api/site";
import { loadProducts } from "@/lib/api/products-load";
import { loadTrending } from "@/lib/api/trending";

export default async function HomePage() {
  const [result, products, trending] = await Promise.all([loadSite(), loadProducts(), loadTrending()]);
  if (result.state !== "ready") return null; // the shell shows the right message
  const [first, ...rest] = products;
  return (
    <>
      <HomeIntro home={result.site.home} />
      <Ticker items={products.map((p) => p.name)} />
      {first ? <FeaturedProduct card={first} /> : null}
      <ProductGrid products={first?.image ? rest : products} />
      {trending?.enabled && trending.items.length > 0 ? <TrendingRail rail={trending} /> : null}
    </>
  );
}
