import { ViewAllLink } from "@/components/shared/view-all-link";
import { LuminaList } from "@/features/products/lumina-list";
import { ProductGrid } from "@/features/products/product-grid";
import type { ProductCard } from "@/lib/api/products";
import type { SectionOf } from "@/lib/api/sections";

/** How many pieces a products section shows when Mission Control has not said. */
export const DEFAULT_SHOWN = 8;

/**
 * The shop, with the products shown large as a featured product already taken out: the grid, or the numbered list
 * whose photo follows the name pointed at, as Mission Control chose for this section.
 */
export function ProductsSection({ section, products, fullPage = false }: {
  section: SectionOf<"products">;
  products: ProductCard[];
  /** A full page of products loaded (counted before the featured ones were taken out), so more may exist. */
  fullPage?: boolean;
}) {
  const headingId = `${section.id}-heading`;
  const shown = products.slice(0, section.count ?? DEFAULT_SHOWN);
  // The link shows when pieces are left out here, or may be waiting beyond the one page the home loads.
  const more = shown.length < products.length || fullPage ? <ViewAllLink label={section.view_all || "View all"} /> : null;
  if (section.layout === "list") return <LuminaList products={shown} heading={section.heading} headingId={headingId} more={more} />;
  return <ProductGrid products={shown} heading={section.heading} headingId={headingId} more={more} />;
}
