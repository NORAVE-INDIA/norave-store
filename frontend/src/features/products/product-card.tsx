import Link from "next/link";
import { memo } from "react";

import { Ornament } from "@/components/shared/ornament";
import { ProductImage } from "@/components/shared/product-image";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { SaveHeart } from "@/features/account/save-heart";
import type { ProductCard as Card } from "@/lib/api/products";
import { formatPrice, formatSaving, piecePrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

import { PieceNote } from "./piece-note";
import { stockToShow } from "./stock-label";

export const CARD_SIZES =
  "(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw";

/**
 * A card that arrives while the shopper scrolls rises softly into place (shared with the new store's card). A plain
 * CSS transition from where the card first appears, so a long list never runs a script per card.
 */
export const RISE =
  "transition-[opacity,translate] duration-(--duration-slow) ease-(--ease-soft) starting:translate-y-4 starting:opacity-0 motion-reduce:transition-none";

/** One product in the grid: a 4:5 photo that breathes larger and shows its second photo on hover, then name and price. */
function ProductCardView({
  card,
  priority,
  rising,
}: {
  card: Card;
  priority?: boolean;
  /** A card that arrives while the shopper scrolls rises softly into place. */
  rising?: boolean;
}) {
  const stock = stockToShow(card.sell_state, card.stock);
  const saving = formatSaving(card.price_paise, card.mrp_paise);
  return (
    <li className={cn("relative", rising && RISE)}>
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
                  stock === "sold_out" && "opacity-60",
                )}
              />
            ) : (
              // No photo yet (most pieces are still to be shot): the house mark on the card ground, never a blank box.
              <div aria-hidden className="flex size-full items-center justify-center">
                <Ornament />
              </div>
            )}
            {card.hover_image ? (
              <ProductImage
                image={{ ...card.hover_image, alt: "" }}
                sizes={CARD_SIZES}
                className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-(--duration-slow) ease-(--ease-soft) group-focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:none)]:hidden"
              />
            ) : null}
          </div>
          <div className="mt-4 flex flex-col gap-1.5">
            <h3 className="font-luxe text-xl leading-snug font-normal text-ink sm:text-2xl">
              {card.name}
            </h3>
            <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm text-foreground">
              <span>{piecePrice(card.price_paise)}</span>
              {card.mrp_paise !== null && saving ? (
                <>
                  <s className="whitespace-nowrap text-muted-foreground">
                    {formatPrice(card.mrp_paise)}
                  </s>
                  {/* Two cards across on a phone leave no room, so the saving waits for wider screens and rows stay even. */}
                  <span className="hidden whitespace-nowrap text-xs text-muted-foreground sm:inline">
                    {saving}
                  </span>
                </>
              ) : null}
            </p>
            <PieceNote as="p" stock={stock} offerEndsAt={card.offer_ends_at} sellState={card.sell_state} className="tracking-label text-xs uppercase text-muted-foreground" />
          </div>
        </Link>
        {/* The heart sits over the photo beside the link, never inside it, with its own 44 px target. */}
        <SaveHeart slug={card.slug} name={card.name} variant="card" className="absolute top-2 right-2 z-10" />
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
