import type { ProductCard as Card } from "@/lib/api/products";

import { ProductCard, ProductCardSkeleton } from "./product-card";

/** The shop grid: two cards across on phones, three from tablets, four on wide screens. */
export const GRID = "grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 md:gap-y-14 xl:grid-cols-4 xl:gap-x-8";

/** The same grid beside a filter column: three across until the widest screens. */
export const GRID_BESIDE_FILTERS = "grid list-none grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 md:gap-y-14 2xl:grid-cols-4 2xl:gap-x-8";

type Props = {
  products: Card[];
  /** The small title above the grid; Mission Control may set it. */
  heading?: string;
  /** Unique when a page has more than one grid. */
  headingId?: string;
};

/** The shop grid. Renders nothing at all when there are no live products. */
export function ProductGrid({ products, heading, headingId = "shop-heading" }: Props) {
  if (products.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="container-page py-16 md:py-24">
      <div className="mb-10 flex flex-col items-center gap-4 text-center md:mb-14">
        <h2 id={headingId} className="tracking-label text-[0.7rem] uppercase text-muted-foreground">
          {heading?.trim() || "Shop"}
        </h2>
      </div>
      <ul className={`${GRID} list-none`}>
        {products.map((card) => (
          <ProductCard key={card.slug} card={card} />
        ))}
      </ul>
    </section>
  );
}

export function ProductGridSkeleton() {
  return (
    <section aria-busy aria-label="Loading products" className="container-page py-16 md:py-24">
      <ul className={`${GRID} list-none`}>
        {Array.from({ length: 8 }, (_, i) => (
          <ProductCardSkeleton key={i} index={i} />
        ))}
      </ul>
    </section>
  );
}
