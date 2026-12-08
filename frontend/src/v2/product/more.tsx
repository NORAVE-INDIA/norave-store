import type { CollectionLink, ProductCard as Card } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { ProductCard } from "../kit/product-card";
import { V2_GRID } from "../sections/products-section";
import { SectionHead } from "../sections/section-head";

/**
 * More pieces from the piece's first collection, under the looks on the new product page (Phase 19f2): the heading
 * with the way to the whole collection, then the cards. Four fill two rows on a phone and one row on a wide screen;
 * where three stand in a row the fourth waits, so no row is left with one card.
 */
export function MoreFrom({ collection, cards }: { collection: CollectionLink; cards: Card[] }) {
  const headingId = "more-from-heading";
  return (
    <section aria-labelledby={headingId} className="container-page py-12 md:py-20">
      <SectionHead id={headingId} heading={`More from ${collection.name}`} more={{ label: "View all", href: `/collections/${collection.slug}` }} />
      <ul className={cn(V2_GRID, "md:max-xl:[&>li:nth-child(4)]:hidden")}>
        {cards.map((card) => (
          <ProductCard key={card.slug} card={card} />
        ))}
      </ul>
    </section>
  );
}
