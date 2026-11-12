import Link from "next/link";
import { memo } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { Reveal } from "@/components/shared/reveal";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { ProductCard as Card } from "@/lib/api/products";
import { formatPrice, formatSaving } from "@/lib/format/price";
import { cn } from "@/lib/utils";

import { stockLabel } from "./stock-label";

export const CARD_SIZES =
  "(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw";

/** One product in the grid: a 4:5 photo that breathes larger and shows its second photo on hover, then name and price. Rises in on scroll. */
function ProductCardView({
  card,
  priority,
  delay = 0,
}: {
  card: Card;
  priority?: boolean;
  delay?: number;
}) {
  const label = stockLabel(card.stock);
  const saving = formatSaving(card.price_paise, card.mrp_paise);
  return (
    <li>
      <Reveal delay={delay}>
        <Link
          href={`/products/${card.slug}`}
          className="group block outline-offset-4"
        >
          <div className="relative aspect-[4/5] overflow-hidden bg-surface">
            {card.image ? (
              <ProductImage
                image={{ ...card.image, alt: card.image.alt || card.name }}
                sizes={CARD_SIZES}
                priority={priority}
                className={cn(
                  "size-full object-cover transition-transform duration-[1400ms] ease-(--ease-soft) motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.05]",
                  card.stock === "sold_out" && "opacity-60",
                )}
              />
            ) : null}
            {card.hover_image ? (
              <ProductImage
                image={{ ...card.hover_image, alt: "" }}
                sizes={CARD_SIZES}
                className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-(--duration-slow) ease-(--ease-soft) group-focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:group-hover:opacity-100"
              />
            ) : null}
          </div>
          <div className="mt-4 flex flex-col gap-1.5">
            <h3 className="font-luxe text-xl leading-snug font-normal text-ink sm:text-2xl">
              {card.name}
            </h3>
            <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm text-foreground">
              <span>{formatPrice(card.price_paise)}</span>
              {card.mrp_paise !== null && saving ? (
                <>
                  <s className="text-muted-foreground">
                    {formatPrice(card.mrp_paise)}
                  </s>
                  <span className="text-xs text-muted-foreground">
                    {saving}
                  </span>
                </>
              ) : null}
            </p>
            {label ? (
              <p className="tracking-label text-[0.65rem] uppercase text-muted-foreground">
                {label}
              </p>
            ) : null}
          </div>
        </Link>
      </Reveal>
    </li>
  );
}

export const ProductCard = memo(ProductCardView);

/** Loading placeholder with the shape of a card. */
export function ProductCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <li aria-hidden>
      <Skeleton className="aspect-[4/5] w-full" />
      <div className="mt-4 flex flex-col gap-2.5">
        <Skeleton className={cn("h-5", skeletonWidth(index))} />
        <Skeleton className={cn("h-3.5", skeletonWidth(index + 2))} />
      </div>
    </li>
  );
}
