import type { ProductCard as Card } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { ProductCard } from "../kit/product-card";
import { V2_GRID } from "../sections/products-section";
import { SectionHead } from "../sections/section-head";

/**
 * Wear it with (U4): the pieces the team picked in Mission Control to wear with this one, in their order, under the
 * looks and above More from. Set like More from, so a fourth card waits where three stand in a row.
 */
export function WearWith({ cards }: { cards: Card[] }) {
  const headingId = "wear-with-heading";
  return (
    <section aria-labelledby={headingId} className="container-page py-12 md:py-20">
      <SectionHead id={headingId} heading="Wear it with" more={null} />
      <ul className={cn(V2_GRID, "md:max-xl:[&>li:nth-child(4)]:hidden")} data-track-from="pairs">
        {cards.map((card) => (
          <ProductCard key={card.slug} card={card} />
        ))}
      </ul>
    </section>
  );
}
