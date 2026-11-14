import { Ticker } from "@/components/shared/ticker";
import type { ProductCard } from "@/lib/api/products";

/** The slow band of product names. Shows nothing while there are no live products. */
export function BandSection({ products }: { products: ProductCard[] }) {
  return <Ticker items={products.map((p) => p.name)} />;
}
