import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { ParallaxImage } from "@/components/shared/parallax-image";
import { Reveal } from "@/components/shared/reveal";
import type { ProductCard as Card } from "@/lib/api/products";
import { formatPrice, formatSaving } from "@/lib/format/price";

import { stockLabel } from "../products/stock-label";

export const FEATURED_SIZES = "(min-width: 1024px) 55vw, 100vw";

/**
 * The first product published, shown large like a page from a lookbook: the
 * photo sinks slowly as the page scrolls, the name and price sit beside it.
 */
export function FeaturedProduct({ card, headingId = "featured-heading" }: { card: Card; headingId?: string }) {
  if (!card.image) return null;
  const label = stockLabel(card.stock);
  const saving = formatSaving(card.price_paise, card.mrp_paise);
  return (
    <section aria-labelledby={headingId} className="container-page py-16 md:py-24">
      <Link href={`/products/${card.slug}`} className="group grid gap-8 outline-offset-8 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:gap-16">
        <ParallaxImage image={{ ...card.image, alt: card.image.alt || card.name }} hover={card.hover_image} sizes={FEATURED_SIZES} className="aspect-[4/5] sm:aspect-[5/4] lg:aspect-[4/5]" />
        <Reveal delay={0.15} className="flex flex-col items-start gap-5 lg:pl-6">
          <h2 id={headingId} className="font-luxe text-[clamp(2.25rem,5vw,4.5rem)] leading-[1.02] font-light text-balance text-ink">
            {card.name}
          </h2>
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-base text-foreground">
            <span>{formatPrice(card.price_paise)}</span>
            {card.mrp_paise !== null && saving ? (
              <>
                <s className="text-muted-foreground">{formatPrice(card.mrp_paise)}</s>
                <span className="text-sm text-muted-foreground">{saving}</span>
              </>
            ) : null}
          </p>
          {label ? <p className="tracking-label text-[0.65rem] uppercase text-muted-foreground">{label}</p> : null}
          <span className="mt-4 inline-flex size-12 items-center justify-center border border-foreground text-foreground transition-colors duration-(--duration-base) group-hover:bg-foreground group-hover:text-background">
            <ArrowUpRight aria-hidden className="size-4 transition-transform duration-(--duration-base) ease-(--ease-soft) group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </Reveal>
      </Link>
    </section>
  );
}
