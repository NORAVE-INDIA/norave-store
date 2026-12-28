import type { ProductCard as Card } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { ProductCard } from "../kit/product-card";
import { V2_GRID } from "../sections/products-section";
import { SectionHead } from "../sections/section-head";
import { HerCard } from "../women/her-card";
import { HerHead } from "../women/kit";

/** Fewer than four stand in the middle on a wide screen, under her centred heading. */
const HER_ROW = "grid list-none grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 md:gap-x-6 xl:flex xl:justify-center xl:[&>li]:w-[calc(25%-1.125rem)]";

type Props = { id: string; heading: string; more?: { label: string; href: string } | null; cards: Card[]; /** under a women's piece, in her heading and cards */ hers?: boolean; /** where a tap on a card came from */ from?: string };

/**
 * A row of other pieces under a product page. Four fill two rows on a phone and one row on a wide screen; where three
 * stand in a row the fourth waits, so no row is left with one card.
 */
export function PieceRow({ id, heading, more = null, cards, hers = false, from }: Props) {
  const Head = hers ? HerHead : SectionHead;
  const One = hers ? HerCard : ProductCard;
  return (
    <section aria-labelledby={id} className="container-page py-12 md:py-20">
      <Head id={id} heading={heading} more={more} />
      <ul className={cn(hers ? HER_ROW : V2_GRID, "md:max-xl:[&>li:nth-child(4)]:hidden")} data-track-from={from}>
        {cards.map((card) => (
          <One key={card.slug} card={card} />
        ))}
      </ul>
    </section>
  );
}
