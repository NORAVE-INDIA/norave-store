"use client";

import { useState } from "react";

import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Img } from "@/lib/api/products";
import { cn } from "@/lib/utils";

const MAIN = "(min-width: 1024px) 50vw, 100vw";
const THUMB = "96px";

/** Phone: swipe through every photo. Desktop: one large photo with thumbnails below. */
export function ProductGallery({ images, name }: { images: Img[]; name: string }) {
  const [active, setActive] = useState(0);
  const withAlt = images.map((img, i) => ({ ...img, alt: img.alt || `${name}, photo ${i + 1}` }));
  if (withAlt.length === 0) return <div className="aspect-[4/5] w-full bg-surface" />;
  const current = withAlt[Math.min(active, withAlt.length - 1)];

  return (
    <div>
      <ul
        aria-label={`${name} photos`}
        className="-mx-(--gutter) flex snap-x snap-mandatory list-none gap-2 overflow-x-auto px-(--gutter) lg:hidden"
      >
        {withAlt.map((img, i) => (
          <li key={i} className="w-[88%] shrink-0 snap-center">
            <div className="aspect-[4/5] overflow-hidden bg-surface">
              <ProductImage image={img} sizes={MAIN} eager={i === 0} className="size-full object-cover" />
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden lg:block">
        <div className="aspect-[4/5] overflow-hidden bg-surface">
          <ProductImage key={active} image={current} sizes={MAIN} priority={active === 0} className="size-full object-cover" />
        </div>
        {withAlt.length > 1 ? (
          <ul className="mt-3 flex list-none gap-3">
            {withAlt.map((img, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-label={`Show photo ${i + 1} of ${withAlt.length}`}
                  aria-current={i === active}
                  onClick={() => setActive(i)}
                  className={cn(
                    "block size-24 overflow-hidden border bg-surface transition-opacity duration-(--duration-base) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                    i === active ? "border-foreground" : "border-transparent opacity-70 hover:opacity-100",
                  )}
                >
                  <ProductImage image={{ ...img, alt: "" }} sizes={THUMB} className="size-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
