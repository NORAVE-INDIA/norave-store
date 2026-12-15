import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HeadingRise } from "@/components/shared/heading-rise";
import { FEATURED_BUTTON } from "@/features/home/featured-product";
import { stockLabel, stockToShow } from "@/features/products/stock-label";
import type { ProductCard, ProductImage as Photo } from "@/lib/api/products";
import { loadProduct } from "@/lib/api/products-load";
import { cn } from "@/lib/utils";

import { Price } from "../kit/price";
import { LABEL, PILL } from "../look";
import { FeaturedFlip } from "./featured-flip";

/**
 * One piece shown large in the new store (Phase 19d2), Maison's split on a computer: the tall rounded photo on the
 * left, and the words and the ink pill on the right. With a mouse the photo turns over to show the piece's photos three
 * by three. One link, so the whole piece opens it. Nothing when the piece is missing or has no photo.
 */
export function FeaturedSection({ card, id, button, grid = [] }: { card: ProductCard | undefined; id: string; button: string; grid?: Photo[] }) {
  if (!card?.image) return null;
  const headingId = `${id}-featured`;
  const label = stockLabel(stockToShow(card.sell_state, card.stock));
  return (
    <section aria-labelledby={headingId} className="container-page py-12 md:py-20">
      <Link
        href={`/products/${card.slug}`}
        className="group grid gap-6 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-center md:gap-14"
      >
        <FeaturedFlip image={card.image} name={card.name} grid={grid} />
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

/** The photos the back of the card shows: whole rows of three, at most nine. Fewer than three shows no back. */
export function gridPhotos(photos: readonly Photo[]): Photo[] {
  return photos.slice(0, Math.floor(Math.min(photos.length, 9) / 3) * 3);
}

/** The featured piece with the photos for the back of its card, read from the piece itself. */
export async function FeaturedWithPhotos(props: { card: ProductCard | undefined; id: string; button: string }) {
  const full = props.card?.image ? await loadProduct(props.card.slug) : null;
  return <FeaturedSection {...props} grid={full?.state === "ready" ? gridPhotos(full.product.images) : []} />;
}
