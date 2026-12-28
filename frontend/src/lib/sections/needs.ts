import type { Product, ProductCard } from "@/lib/api/products";
import type { Section } from "@/lib/api/sections";

/** What a page's sections need loaded, so nothing is fetched that no section shows. */
export function sectionNeeds(sections: Section[]): { products: boolean; trending: boolean; looks: boolean; collections: boolean; stories: boolean } {
  return {
    products: sections.some((s) => s.type === "band" || s.type === "featured" || s.type === "products"),
    trending: sections.some((s) => s.type === "trending"),
    looks: sections.some((s) => s.type === "lookbook"),
    collections: sections.some((s) => s.type === "tiles"),
    stories: sections.some((s) => s.type === "journal"),
  };
}

/** A product as a card, for a featured product that is not among the first live products. */
export function cardOfProduct(p: Product): ProductCard {
  return {
    slug: p.slug,
    name: p.name,
    price_paise: p.price_paise,
    mrp_paise: p.mrp_paise,
    image: p.images[0] ?? null,
    hover_image: p.images[1] ?? null,
    stock: p.stock,
    sell_state: p.sell_state,
  };
}

/** The featured sections that can be shown, by product slug. A product with no photo is not shown large. */
export function shownFeatured(sections: Section[], cards: Map<string, ProductCard>): Map<string, ProductCard> {
  const out = new Map<string, ProductCard>();
  for (const s of sections) {
    if (s.type !== "featured") continue;
    const card = cards.get(s.product_slug);
    if (card?.image) out.set(s.product_slug, card);
  }
  return out;
}

/** The shop grid: every product except those shown large as a featured product. */
export function shopCards(products: ProductCard[], featured: Set<string>): ProductCard[] {
  return featured.size === 0 ? products : products.filter((p) => !featured.has(p.slug));
}
