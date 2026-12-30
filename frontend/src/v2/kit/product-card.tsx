import { memo } from "react";

import { Ornament } from "@/components/shared/ornament";
import { HoverBurn } from "@/components/shared/hover-burn";
import { ProductImage } from "@/components/shared/product-image";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { SaveHeart } from "@/features/account/save-heart";
import { CARD_SIZES, RISE } from "@/features/products/product-card";
import { PieceNote } from "@/features/products/piece-note";
import { stockToShow } from "@/features/products/stock-label";
import type { ProductCard as Card } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";
import { CardLink } from "./card-link";
import { Price } from "./price";
import { QuickAdd } from "./quick-add";

/**
 * A piece in the new store's grids (Phase 19d2, used again by the shop in 19e): a rounded 4:5 photo that shows its
 * second photo on hover, the stock word on the photo, then the name in the display face and the kit price. The heart
 * sits over the photo beside the link, never inside it. No script moves a card but the change of its photo, drawn only while a pointer or the keyboard is on it.
 */
function ProductCardView({ card, priority, rising }: { card: Card; priority?: boolean; rising?: boolean }) {
  const stock = stockToShow(card.sell_state, card.stock);
  const photo = (
    <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-surface">
      {card.image ? (
        <ProductImage
          image={{ ...card.image, alt: card.image.alt || card.name }}
          sizes={CARD_SIZES}
          own={card.hover_image !== null}
          priority={priority}
          className={cn(
            "size-full object-cover",
            // Only a lone photo comes closer: with a second one, the change is the answer.
            !card.hover_image && "transition-transform duration-700 ease-out motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.04]",
            stock === "sold_out" && "opacity-60",
          )}
        />
      ) : (
        // No photo yet: the house mark on the card ground, never a blank box.
        <div aria-hidden className="flex size-full items-center justify-center">
          <Ornament />
        </div>
      )}
      {card.hover_image ? (
        <ProductImage
          image={{ ...card.hover_image, alt: "" }}
          sizes={CARD_SIZES}
          own
          second
          // A sold-out piece stays dimmed on its second photo too. A touch screen never shows it, so it is not loaded there.
          className={cn(
            "absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-300 ease-out motion-reduce:transition-none [@media(hover:none)]:hidden",
            stock === "sold_out" ? "[@media(hover:hover)]:group-focus-visible:opacity-60 [@media(hover:hover)]:group-hover:opacity-60" : "[@media(hover:hover)]:group-focus-visible:opacity-100 [@media(hover:hover)]:group-hover:opacity-100",
          )}
        />
      ) : null}
      {/* A sold-out piece keeps the plain fade, dimmed as it is. */}
      {card.image && card.hover_image && stock !== "sold_out" ? <HoverBurn /> : null}
      <PieceNote
        stock={stock}
        offerEndsAt={card.offer_ends_at}
        sellState={card.sell_state}
        className={cn(LABEL, "absolute bottom-2.5 left-2.5 rounded-full bg-card/85 px-2.5 py-1 text-foreground backdrop-blur-md")}
      />
    </div>
  );
  return (
    <li className={cn("season-pool relative", rising && RISE)}>
      <CardLink
        slug={card.slug}
        className="group block rounded-card outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        photo={photo}
      >
        <div className="mt-3 grid gap-1 px-0.5">
          <h3 className="font-luxe text-lg leading-snug text-pretty text-foreground sm:text-xl">{card.name}</h3>
          <Price paise={card.price_paise} mrp={card.mrp_paise} className="text-sm" />
        </div>
      </CardLink>
      <SaveHeart slug={card.slug} name={card.name} variant="card" className="absolute top-2 right-2 z-10 rounded-full bg-card/80 backdrop-blur-md" />
      {/* Under the heart, beside the link and never inside it, so the stock word keeps the photo's foot. */}
      <div className="absolute top-[3.625rem] right-2 z-10">
        <QuickAdd card={card} />
      </div>
    </li>
  );
}

export const ProductCard = memo(ProductCardView);

/** Loading placeholder with the shape of the new card: the rounded photo, then the name and price. */
export function ProductCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <li aria-hidden>
      <Skeleton className="aspect-[4/5] w-full rounded-card" />
      <div className="mt-3 flex flex-col gap-2 px-0.5">
        <Skeleton className={cn("h-5", skeletonWidth(index))} />
        <Skeleton className={cn("h-3.5", skeletonWidth(index + 2))} />
      </div>
    </li>
  );
}
