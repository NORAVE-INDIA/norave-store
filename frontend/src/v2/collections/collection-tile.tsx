import Link from "next/link";
import { memo } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { CARD_SIZES } from "@/features/products/product-card";
import type { CollectionCard } from "@/lib/api/collections";
import { type Side, withSide } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";

type Props = { collection: CollectionCard; level?: "h2" | "h3"; priority?: boolean; sizes?: string; side?: Side };

/**
 * One collection as a rounded photo card, its name light over a soft shade at the foot (Phase 19d2, 19e3). The home's
 * category tiles and the page of every collection. Without a photo the name sits in the page's own ink.
 */
function CollectionTileView({ collection: c, level: Name = "h2", priority, sizes = CARD_SIZES, side }: Props) {
  return (
    <li className="season-pool relative">
      <Link
        href={withSide(`/collections/${c.slug}`, side ?? null)}
        className={cn(
          "group relative isolate flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-card bg-surface shadow-lift outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background",
          c.cover ? "on-photo" : "text-foreground",
        )}
      >
        {c.cover ? (
          <>
            <ProductImage
              image={{ ...c.cover, alt: c.cover.alt || c.name }}
              sizes={sizes}
              priority={priority}
              className="absolute inset-0 -z-10 size-full object-cover transition-transform duration-700 ease-out motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.04]"
            />
            <div aria-hidden className="photo-scrim absolute inset-0 -z-10" />
          </>
        ) : null}
        <div className="grid gap-1 p-4 md:p-5">
          <Name className="font-luxe text-xl leading-tight text-balance sm:text-2xl">{c.name}</Name>
          <p className={cn(LABEL, "opacity-85 tabular-nums")}>{c.count === 0 ? "Coming soon" : `${c.count} ${c.count === 1 ? "piece" : "pieces"}`}</p>
        </div>
      </Link>
    </li>
  );
}

export const CollectionTile = memo(CollectionTileView);
