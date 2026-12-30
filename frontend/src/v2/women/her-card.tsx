import { Users } from "lucide-react";
import { memo } from "react";

import { Ornament } from "@/components/shared/ornament";
import { HoverBurn } from "@/components/shared/hover-burn";
import { ProductImage } from "@/components/shared/product-image";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { SaveHeart } from "@/features/account/save-heart";
import { PieceNote } from "@/features/products/piece-note";
import { CARD_SIZES, RISE } from "@/features/products/product-card";
import { stockToShow } from "@/features/products/stock-label";
import type { ProductCard as Card } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { CardLink } from "../kit/card-link";
import { Price } from "../kit/price";
import { QuickAdd } from "../kit/quick-add";
import { LABEL } from "../look";
import { HER_ZOOM } from "./kit";

/** The frosted plate a piece stands on, cut with the house curve. */
const PLATE = "flex h-full flex-col bg-(--plate) p-2 pb-4 [clip-path:url(#her-curve)] md:p-2.5 md:pb-5";
const PHOTO = "relative aspect-[3/4] w-full overflow-hidden bg-surface [clip-path:url(#her-curve)]";

/**
 * A piece on the women's side: the photo and its frosted plate cut in the same curve, the heart resting in the dip, the
 * name, price and button in the middle. The same card data, link, heart and quick add as the store's own card. The
 * shadow and the focus ring are drawn outside the curve, which would cut an ordinary one off.
 */
function HerCardView({ card, priority, rising, className }: { card: Card; priority?: boolean; rising?: boolean; className?: string }) {
  const stock = stockToShow(card.sell_state, card.stock);
  const gone = stock === "sold_out";
  const photo = (
    <div className={PHOTO}>
      {card.image ? (
        <ProductImage
          image={{ ...card.image, alt: card.image.alt || card.name }}
          sizes={CARD_SIZES}
          own={card.hover_image !== null}
          priority={priority}
          className={cn("size-full object-cover", !card.hover_image && ["[@media(hover:hover)]:group-hover:scale-[1.035]", HER_ZOOM], gone && "opacity-60")}
        />
      ) : (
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
          className={cn(
            "absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-300 ease-out motion-reduce:transition-none [@media(hover:none)]:hidden",
            gone ? "[@media(hover:hover)]:group-focus-visible:opacity-60 [@media(hover:hover)]:group-hover:opacity-60" : "[@media(hover:hover)]:group-focus-visible:opacity-100 [@media(hover:hover)]:group-hover:opacity-100",
          )}
        />
      ) : null}
      {/* A sold-out piece keeps the plain fade, dimmed as it is. */}
      {card.image && card.hover_image && !gone ? <HoverBurn /> : null}
      <PieceNote
        stock={stock}
        offerEndsAt={card.offer_ends_at}
        sellState={card.sell_state}
        className={cn(LABEL, "absolute bottom-3 left-1/2 w-max max-w-[92%] -translate-x-1/2 rounded-full bg-card/90 px-3 py-1.5 text-center text-foreground")}
      />
    </div>
  );
  return (
    <li className={cn("season-pool season-charm relative drop-shadow-(--her-shadow) has-[>div_a:focus-visible]:[filter:var(--her-focus)]", rising && RISE, className)}>
      <div className={PLATE}>
        <CardLink slug={card.slug} className="group flex w-full flex-1 flex-col text-center outline-none" photo={photo}>
          <div className="mt-4 flex flex-1 flex-col items-center gap-1 px-1">
            <h3 className="font-luxe text-[1.3rem] leading-[1.05] font-medium text-balance text-foreground md:text-2xl">{card.name}</h3>
            <Price paise={card.price_paise} mrp={card.mrp_paise} className="justify-center text-sm" />
            {card.made_for === "everyone" ? (
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Users aria-hidden strokeWidth={1.5} className="size-3.5" />
                For everyone
              </p>
            ) : null}
          </div>
        </CardLink>
        <QuickAdd card={card} words className="mx-auto mt-3.5" />
      </div>
      <SaveHeart slug={card.slug} name={card.name} variant="card" className="absolute top-1.5 left-1/2 z-10 -translate-x-1/2 rounded-full bg-card shadow-(--lift) hover:bg-card md:top-2" />
    </li>
  );
}

export const HerCard = memo(HerCardView);

/** Loading placeholder with the shape of her card: the plate and photo in the curve, then the name, price and button. */
export function HerCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <li aria-hidden className="drop-shadow-(--her-shadow)">
      <div className={PLATE}>
        <Skeleton className="aspect-[3/4] w-full [clip-path:url(#her-curve)]" />
        <div className="mt-4 flex flex-1 flex-col items-center gap-2 px-1">
          <Skeleton className={cn("h-5", skeletonWidth(index))} />
          <Skeleton className={cn("h-3.5", skeletonWidth(index + 2))} />
        </div>
        <Skeleton className="mx-auto mt-3.5 h-11 w-32 rounded-full" />
      </div>
    </li>
  );
}
