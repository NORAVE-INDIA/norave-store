import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HeadingRise } from "@/components/shared/heading-rise";
import { ProductImage } from "@/components/shared/product-image";
import { FEATURED_BUTTON } from "@/features/home/featured-product";
import { PieceNote } from "@/features/products/piece-note";
import { stockToShow } from "@/features/products/stock-label";
import type { ProductCard, ProductImage as Photo } from "@/lib/api/products";
import { loadProduct } from "@/lib/api/products-load";
import { FULL_WIDTH } from "@/lib/photo-sizes";
import { cn } from "@/lib/utils";

import { Price } from "../kit/price";
import { LABEL, PILL } from "../look";
import { FocusGrid } from "./focus-grid";

/**
 * One piece shown large in the new store (Phase 19d2), Maison's split on a computer: the tall rounded photo on the
 * left, and the words and the ink pill on the right. On a computer the photo is a lens over the piece's photos, three
 * to a row, that opens the one under the mouse (owner, 15 Dec 2026); a phone keeps the one photo. One link, so the
 * whole piece opens it. Nothing when the piece is missing or has no photo.
 */
export function FeaturedSection({ card, id, button, grid = [] }: { card: ProductCard | undefined; id: string; button: string; grid?: Photo[] }) {
  if (!card?.image) return null;
  const headingId = `${id}-featured`;
  const lens = grid.length >= 3;
  return (
    <section aria-labelledby={headingId} className="container-page py-12 md:py-20">
      <Link
        href={`/products/${card.slug}`}
        className="group grid gap-6 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-center md:gap-14"
      >
        <div className="season-halo relative aspect-[4/5] overflow-hidden rounded-card bg-surface shadow-lift">
          <ProductImage
            image={{ ...card.image, alt: card.image.alt || card.name }}
            sizes={SIZES}
            // With the lens, the photo stays still so the grid opens from exactly what is shown.
            className={cn("size-full object-cover", !lens && "transition-transform duration-700 ease-out motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.03]")}
          />
          {lens ? <FocusGrid photos={grid} href={`/products/${card.slug}`} columns={3} rows={grid.length / 3} className="absolute inset-0 hidden bg-background md:block" /> : null}
        </div>
        <div className="flex flex-col items-start gap-4 md:gap-5">
          <PieceNote as="p" stock={stockToShow(card.sell_state, card.stock)} offerEndsAt={card.offer_ends_at} sellState={card.sell_state} className={cn(LABEL, "text-muted-foreground")} />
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

/** The photo is about half the page wide from 768px, where the split starts, and the whole width below. */
const SIZES = `(min-width: 768px) 52vw, ${FULL_WIDTH}`;

/** The photos the lens shows: whole rows of three, at most nine. Fewer than three keeps the one photo. */
export function gridPhotos(photos: readonly Photo[]): Photo[] {
  return photos.slice(0, Math.floor(Math.min(photos.length, 9) / 3) * 3);
}

/** The featured piece with the photos for its lens, read from the piece itself. */
export async function FeaturedWithPhotos(props: { card: ProductCard | undefined; id: string; button: string }) {
  const full = props.card?.image ? await loadProduct(props.card.slug) : null;
  return <FeaturedSection {...props} grid={full?.state === "ready" ? gridPhotos(full.product.images) : []} />;
}
