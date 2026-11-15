import Link from "next/link";

import { ProductImage } from "@/components/shared/product-image";
import type { TrendingItem } from "@/lib/api/trending";
import { formatPrice } from "@/lib/format/price";

/**
 * The trending pieces as a plain row, for a browser that cannot draw the 3D rail: each piece's cut-out (or photo),
 * name and price, linking to it. Swipe sideways on a phone.
 */
export function RailStill({ items }: { items: TrendingItem[] }) {
  return (
    <ul className="container-page flex snap-x snap-mandatory gap-6 overflow-x-auto pb-4 md:grid md:grid-cols-4 md:overflow-visible">
      {items.map((it) => {
        const img = it.rail?.front ?? it.image;
        return (
          <li key={it.slug} className="w-44 shrink-0 snap-start md:w-auto">
            <Link href={`/products/${it.slug}`} className="group block outline-offset-4">
              <div className="aspect-[3/4] overflow-hidden">
                {img ? <ProductImage image={{ ...img, alt: img.alt || it.name }} sizes="(min-width: 768px) 25vw, 45vw" className="size-full object-contain transition-transform duration-(--duration-slow) ease-(--ease-soft) group-hover:-translate-y-1 motion-reduce:transition-none" /> : null}
              </div>
              <p className="tracking-label mt-3 text-[0.65rem] uppercase text-foreground">{it.name}</p>
              <p className="text-sm tabular-nums text-muted-foreground">{formatPrice(it.price_paise)}</p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
