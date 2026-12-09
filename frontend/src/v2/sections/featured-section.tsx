import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HeadingRise } from "@/components/shared/heading-rise";
import { ProductImage } from "@/components/shared/product-image";
import { FEATURED_BUTTON } from "@/features/home/featured-product";
import { stockLabel, stockToShow } from "@/features/products/stock-label";
import type { ProductCard } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { Price } from "../kit/price";
import { LABEL, PILL } from "../look";

/** The photo is about half the page wide from 768px, where the split starts, and the whole width below. */
const SIZES = "(min-width: 768px) 52vw, 100vw";

/**
 * One piece shown large in the new store (Phase 19d2), Maison's split on a computer: the tall rounded photo on the
 * left, its second photo resting on its corner, and the words and the ink pill on the right. One link, so the whole
 * piece opens it. Nothing when the piece is missing or has no photo.
 */
export function FeaturedSection({ card, id, button }: { card: ProductCard | undefined; id: string; button: string }) {
  if (!card?.image) return null;
  const headingId = `${id}-featured`;
  const label = stockLabel(stockToShow(card.sell_state, card.stock));
  return (
    <section aria-labelledby={headingId} className="container-page py-12 md:py-20">
      <Link
        href={`/products/${card.slug}`}
        className="group grid gap-6 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-center md:gap-14"
      >
        <div className="relative">
          <div className="aspect-[4/5] overflow-hidden rounded-card bg-surface shadow-lift">
            <ProductImage
              image={{ ...card.image, alt: card.image.alt || card.name }}
              sizes={SIZES}
              className="size-full object-cover transition-transform duration-700 ease-out motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.03]"
            />
          </div>
          {card.hover_image ? (
            <div aria-hidden className="absolute -right-3 bottom-[12%] hidden aspect-[4/5] w-[32%] overflow-hidden rounded-inner border-4 border-background shadow-lift transition-transform duration-500 ease-out motion-reduce:transition-none lg:block [@media(hover:hover)]:group-hover:-translate-y-2">
              <ProductImage image={{ ...card.hover_image, alt: "" }} sizes="20vw" className="size-full object-cover" />
            </div>
          ) : null}
        </div>
        <div className="flex flex-col items-start gap-4 md:gap-5">
          {label ? <p className={cn(LABEL, "text-muted-foreground")}>{label}</p> : null}
          <HeadingRise as="h2" id={headingId} text={card.name} className="text-[clamp(2.25rem,5vw,4.5rem)] font-luxe font-light leading-[0.98] text-balance text-foreground" />
          <Price paise={card.price_paise} mrp={card.mrp_paise} className="text-lg" />
          <span className={cn(PILL, "mt-2")}>
            {button || FEATURED_BUTTON}
            <ArrowRight aria-hidden strokeWidth={1.75} className="size-4 transition-transform duration-200 ease-snap motion-reduce:transition-none [@media(hover:hover)]:group-hover:translate-x-0.5" />
          </span>
        </div>
      </Link>
    </section>
  );
}
