import { Ticker } from "@/components/shared/ticker";
import type { ProductCard } from "@/lib/api/products";

/** The slow band of product names in the new store (Phase 19d2): the display face in a rounded strip. */
export function BandSection({ products }: { products: ProductCard[] }) {
  if (products.length === 0) return null;
  return (
    <div className="container-page py-4 md:py-8">
      <div className="overflow-hidden rounded-card bg-surface">
        {/* The names fade in and out at the strip's rounded ends, moving or still, never cut mid word. */}
        <Ticker
          items={products.map((p) => p.name)}
          className="border-0 [mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)]"
          itemClassName="font-display text-xl font-normal text-foreground sm:text-2xl"
        />
      </div>
    </div>
  );
}
