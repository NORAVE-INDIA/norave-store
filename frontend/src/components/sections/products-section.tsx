import { ProductGrid } from "@/features/products/product-grid";
import type { ProductCard } from "@/lib/api/products";
import type { SectionOf } from "@/lib/api/sections";

/** The shop grid, with the products shown large as a featured product already taken out. */
export function ProductsSection({ section, products }: { section: SectionOf<"products">; products: ProductCard[] }) {
  return <ProductGrid products={products} heading={section.heading} headingId={`${section.id}-heading`} />;
}
