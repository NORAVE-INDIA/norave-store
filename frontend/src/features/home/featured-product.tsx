import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { FloatingStage } from "@/components/shared/floating-stage";
import { HeadingRise } from "@/components/shared/heading-rise";
import { Magnetic } from "@/components/shared/magnetic";
import { ProductImage } from "@/components/shared/product-image";
import type { ProductCard as Card } from "@/lib/api/products";
import { formatPrice, formatSaving, piecePrice } from "@/lib/format/price";
import { FULL_WIDTH } from "@/lib/photo-sizes";

import { PieceNote } from "../products/piece-note";
import { stockToShow } from "../products/stock-label";

export const FEATURED_SIZES = `(min-width: 1024px) 55vw, ${FULL_WIDTH}`;
/** The button's words when Mission Control sets none. */
export const FEATURED_BUTTON = "View the piece";

/**
 * One product shown large: its photo floats above the page with a reflection, its second photo rests beside it
 * and lifts when pointed at, the name rises into place with the price under a short rule.
 */
export function FeaturedProduct({ card, headingId = "featured-heading", button = FEATURED_BUTTON }: { card: Card; headingId?: string; button?: string }) {
  if (!card.image) return null;
  const saving = formatSaving(card.price_paise, card.mrp_paise);
  return (
    <section aria-labelledby={headingId} className="container-page py-16 md:py-28">
      <Link href={`/products/${card.slug}`} className="group grid gap-10 outline-offset-8 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-20">
        <div className="relative">
          <FloatingStage image={{ ...card.image, alt: card.image.alt || card.name }} sizes={FEATURED_SIZES} loupe={false} className="mx-auto w-full max-w-xl" />
          {card.hover_image ? (
            <div aria-hidden className="absolute -right-2 bottom-[18%] hidden w-[34%] overflow-hidden bg-surface shadow-[0_24px_40px_-16px_rgba(0,0,0,0.35)] transition-transform duration-(--duration-slow) ease-(--ease-soft) group-hover:-translate-y-2 motion-reduce:transition-none lg:block">
              <div className="aspect-[4/5]">
                <ProductImage image={{ ...card.hover_image, alt: "" }} sizes="20vw" className="size-full object-cover" />
              </div>
            </div>
          ) : null}
        </div>
        <div className="flex flex-col items-start gap-6 lg:pl-4">
          <PieceNote as="p" stock={stockToShow(card.sell_state, card.stock)} offerEndsAt={card.offer_ends_at} sellState={card.sell_state} className="tracking-label text-[0.65rem] uppercase text-muted-foreground" />
          <HeadingRise as="h2" id={headingId} text={card.name} className="font-luxe text-[clamp(2.5rem,5.6vw,5.25rem)] leading-[0.98] font-light text-balance text-ink" />
          <div aria-hidden className="h-px w-16 bg-border-strong" />
          <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-lg tabular-nums text-foreground">
            <span>{piecePrice(card.price_paise)}</span>
            {card.mrp_paise !== null && saving ? (
              <>
                <s className="text-base text-muted-foreground">{formatPrice(card.mrp_paise)}</s>
                <span className="text-sm text-muted-foreground">{saving}</span>
              </>
            ) : null}
          </p>
          <Magnetic className="mt-2">
            <span className="tracking-label inline-flex min-h-14 items-center justify-center gap-3 border border-foreground px-7 text-[0.7rem] uppercase text-foreground transition-colors duration-(--duration-base) group-hover:bg-foreground group-hover:text-background">
              {button}
              <ArrowUpRight aria-hidden className="size-4 transition-transform duration-(--duration-base) ease-(--ease-soft) group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </Magnetic>
        </div>
      </Link>
    </section>
  );
}
