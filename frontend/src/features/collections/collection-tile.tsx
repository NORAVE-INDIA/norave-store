import Link from "next/link";
import { memo } from "react";

import { ProductImage } from "@/components/shared/product-image";
import type { CollectionCard } from "@/lib/api/collections";
import { FULL_WIDTH } from "@/lib/photo-sizes";

const SIZES = `(min-width: 1280px) 33vw, (min-width: 640px) 50vw, ${FULL_WIDTH}`;

/** One collection on the page of every collection: its cover, its name and how many pieces it holds. */
function CollectionTileView({ collection, priority, level: Name = "h2" }: { collection: CollectionCard; priority?: boolean; level?: "h2" | "h3" }) {
  const { count } = collection;
  return (
    <li>
      <Link href={`/collections/${collection.slug}`} className="group block outline-offset-4">
        <div className="relative aspect-[4/5] overflow-hidden bg-surface">
          {collection.cover ? (
            <ProductImage
              image={{ ...collection.cover, alt: collection.cover.alt || collection.name }}
              sizes={SIZES}
              priority={priority}
              className="size-full object-cover transition-transform duration-[1400ms] ease-(--ease-soft) motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.04]"
            />
          ) : null}
        </div>
        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <Name className="font-luxe text-2xl leading-snug font-normal text-balance text-ink sm:text-3xl">{collection.name}</Name>
          <p className="tracking-label shrink-0 text-[0.65rem] uppercase text-muted-foreground tabular-nums">
            {count === 0 ? "Coming soon" : `${count} ${count === 1 ? "piece" : "pieces"}`}
          </p>
        </div>
      </Link>
    </li>
  );
}

export const CollectionTile = memo(CollectionTileView);
