import { DEFAULT_SHOWN } from "@/components/sections/products-section";
import { ViewAllLink } from "@/components/shared/view-all-link";
import { LuminaList } from "@/features/products/lumina-list";
import type { ProductCard as Card } from "@/lib/api/products";
import type { SectionOf } from "@/lib/api/sections";

import { ProductCard } from "../kit/product-card";
import { SectionHead } from "./section-head";

/** The new store's grid: two across on a phone, three from a tablet, four on a wide screen. */
export const V2_GRID = "grid list-none grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-5 md:gap-y-12 xl:grid-cols-4";

/**
 * The shop on a page in the new store (Phase 19d2), with the heading row and its way to every piece above the grid.
 * The numbered list layout keeps today's look until the shop pages are redrawn (19e).
 */
export function ProductsSection({ section, products, fullPage = false }: { section: SectionOf<"products">; products: Card[]; fullPage?: boolean }) {
  if (products.length === 0) return null;
  const headingId = `${section.id}-heading`;
  const shown = products.slice(0, section.count ?? DEFAULT_SHOWN);
  const label = section.view_all || "View all";
  // The link shows when pieces are left out here, or may be waiting beyond the one page the home loads.
  const leftOut = shown.length < products.length || fullPage;
  if (section.layout === "list") return <LuminaList products={shown} heading={section.heading} headingId={headingId} more={leftOut ? <ViewAllLink label={label} /> : null} />;
  return (
    <section aria-labelledby={headingId} className="container-page py-12 md:py-20">
      <SectionHead id={headingId} heading={section.heading?.trim() || "Shop"} more={leftOut ? { label, href: "/shop" } : null} />
      <ul className={V2_GRID}>
        {shown.map((card, i) => (
          <ProductCard key={card.slug} card={card} priority={i < 2} />
        ))}
      </ul>
    </section>
  );
}
