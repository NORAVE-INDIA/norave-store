import { Ticker } from "@/components/shared/ticker";
import type { ProductCard } from "@/lib/api/products";

/** The slow band of product names in the new store (Phase 19d2): the display face in a rounded strip. */
export function BandSection({ products }: { products: ProductCard[] }) {
  if (products.length === 0) return null;
  return (
    <div className="container-page py-4 md:py-8">
      <Ticker items={products.map((p) => p.name)} className="rounded-card border-0 bg-surface" itemClassName="font-display text-xl font-normal text-foreground sm:text-2xl" />
    </div>
  );
}
