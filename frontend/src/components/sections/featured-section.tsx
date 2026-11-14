import { FeaturedProduct } from "@/features/home/featured-product";
import type { ProductCard } from "@/lib/api/products";

/** One product shown large. Nothing when it is missing or has no photo. */
export function FeaturedSection({ card }: { card: ProductCard | undefined }) {
  return card ? <FeaturedProduct card={card} /> : null;
}
