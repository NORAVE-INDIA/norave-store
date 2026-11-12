import { HomeIntro } from "@/features/home/home-intro";
import { ProductGrid } from "@/features/products/product-grid";
import { loadSite } from "@/lib/api/site";
import { loadProducts } from "@/lib/api/products-load";

export default async function HomePage() {
  const [result, products] = await Promise.all([loadSite(), loadProducts()]);
  if (result.state !== "ready") return null; // the shell shows the right message
  return (
    <>
      <HomeIntro home={result.site.home} />
      <ProductGrid products={products} />
    </>
  );
}
