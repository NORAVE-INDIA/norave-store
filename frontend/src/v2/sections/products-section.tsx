import { DEFAULT_SHOWN } from "@/components/sections/products-section";
import { ViewAllLink } from "@/components/shared/view-all-link";
import { LuminaList } from "@/features/products/lumina-list";
import { getLooks } from "@/lib/api/looks";
import type { ProductCard as Card } from "@/lib/api/products";
import type { SectionOf } from "@/lib/api/sections";
import { HIS_LOOKBOOK } from "@/lib/side/side";

import { ProductCard } from "../kit/product-card";
import { V2_GRID } from "../look";
import { isWide } from "../looks/pins";
import { WornTile } from "../looks/worn-tile";
import { SectionHead } from "./section-head";

/**
 * The shop on a page in the new store (Phase 19d2), with the heading row and its way to every piece above the grid.
 * The numbered list layout keeps today's look until the shop pages are redrawn (19e).
 */
export async function ProductsSection({ section, products, fullPage = false }: { section: SectionOf<"products">; products: Card[]; fullPage?: boolean }) {
  if (products.length === 0) return null;
  const headingId = `${section.id}-heading`;
  const shown = products.slice(0, section.count ?? DEFAULT_SHOWN);
  const label = section.view_all || "View all";
  // The link shows when pieces are left out here, or may be waiting beyond the one page the home loads.
  const leftOut = shown.length < products.length || fullPage;
  if (section.layout === "list") return <LuminaList products={shown} heading={section.heading} headingId={headingId} more={leftOut ? <ViewAllLink label={label} /> : null} />;
  // An odd piece out gets the way to the Lookbook beside it. The last tall look, as the first may be on the page already.
  const worn = shown.length % 2 ? (await getLooks("men")).filter((l) => l.kind === "scene" && !isWide(l)).at(-1) : undefined;
  return (
    <section aria-labelledby={headingId} className="container-page py-12 md:py-20">
      <SectionHead id={headingId} heading={section.heading?.trim() || "Shop"} more={leftOut ? { label, href: "/shop" } : null} />
      <ul className={V2_GRID}>
        {shown.map((card) => (
          <ProductCard key={card.slug} card={card} />
        ))}
        {worn ? <WornTile look={worn} href={HIS_LOOKBOOK} shape="rounded-card" sizes="(min-width: 80rem) 25vw, (min-width: 48rem) 33vw, 50vw" /> : null}
      </ul>
    </section>
  );
}
