import { FeaturedProduct } from "@/features/home/featured-product";
import type { ProductCard } from "@/lib/api/products";

/** One product shown large. Nothing when it is missing or has no photo. */
export function FeaturedSection({ card, id }: { card: ProductCard | undefined; id: string }) {
  return card ? <FeaturedProduct card={card} headingId={`${id}-featured`} /> : null;
}
