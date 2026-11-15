import { LuminaList } from "@/features/products/lumina-list";
import { ProductGrid } from "@/features/products/product-grid";
import type { ProductCard } from "@/lib/api/products";
import type { SectionOf } from "@/lib/api/sections";

/**
 * The shop, with the products shown large as a featured product already taken out: the grid, or the numbered list
 * whose photo follows the name pointed at, as Mission Control chose for this section.
 */
export function ProductsSection({ section, products }: { section: SectionOf<"products">; products: ProductCard[] }) {
  const headingId = `${section.id}-heading`;
  if (section.layout === "list") return <LuminaList products={products} heading={section.heading} headingId={headingId} />;
  return <ProductGrid products={products} heading={section.heading} headingId={headingId} />;
}
