import type { ReactNode } from "react";

import { PRODUCTS_PAGE, type ProductCard } from "@/lib/api/products";
import { loadProduct, loadProducts } from "@/lib/api/products-load";
import { getLooks } from "@/lib/api/looks";
import type { CollectionCard } from "@/lib/api/collections";
import { loadCollections, loadShop } from "@/lib/api/collections-load";
import { loadStories } from "@/lib/api/pages-load";
import type { Section, SectionOf, Story } from "@/lib/api/sections";
import { loadTrending } from "@/lib/api/trending";
import { cardOfProduct, sectionNeeds, shopCards, shownFeatured } from "@/lib/sections/needs";
import { NOTIFY_DEFAULTS, type NotifyWords } from "@/lib/notify-defaults";
import { groupPeople } from "@/lib/sections/people";
import { sectionPlaces } from "@/lib/sections/places";
import type { Side } from "@/lib/side/side";

import { BandSection } from "./band-section";
import { DocumentSection } from "./document-section";
import { FeaturedSection } from "./featured-section";
import { HeroSection } from "./hero-section";
import { LookbookSection } from "./lookbook-section";
import { PhotoSection } from "./photo-section";
import { ProductsSection } from "./products-section";
import { TeamSection } from "./team-section";
import { TextSection } from "./text-section";
import { SignupSection } from "./signup-section";
import { TilesSection } from "./tiles-section";
import { TrendingSection } from "./trending-section";

/** Cards for the featured products, from the live list when they are in it, else one by one. */
export async function featuredCards(sections: Section[], products: ProductCard[]): Promise<Map<string, ProductCard>> {
  const known = new Map(products.map((p) => [p.slug, p]));
  const missing = [...new Set(sections.flatMap((s) => (s.type === "featured" && !known.has(s.product_slug) ? [s.product_slug] : [])))];
  const found = await Promise.all(missing.map((slug) => loadProduct(slug)));
  found.forEach((r) => {
    if (r.state === "ready") known.set(r.product.slug, cardOfProduct(r.product));
  });
  return known;
}

/** The section renderers that differ between today's store and the new one; the new store passes its own (19d2). */
type Draw<T extends (props: never) => ReactNode> = (props: Parameters<T>[0]) => ReactNode;
export type SectionDraw = {
  hero: Draw<typeof HeroSection>;
  photo: Draw<typeof PhotoSection>;
  text: Draw<typeof TextSection>;
  products: Draw<typeof ProductsSection>;
  tiles: Draw<typeof TilesSection>;
  band: Draw<typeof BandSection>;
  featured: Draw<typeof FeaturedSection>;
  team: Draw<typeof TeamSection>;
  lookbook: Draw<typeof LookbookSection>;
  trending: Draw<typeof TrendingSection>;
  /** The way to the women's side, and her newest stories: each belongs to one side of the new store, so the others draw nothing. */
  door?: (props: { section: SectionOf<"door"> }) => ReactNode;
  journal?: (props: { section: SectionOf<"journal">; stories: Story[] }) => ReactNode;
};
const TODAY: SectionDraw = { hero: HeroSection, photo: PhotoSection, text: TextSection, products: ProductsSection, tiles: TilesSection, band: BandSection, featured: FeaturedSection, team: TeamSection, lookbook: LookbookSection, trending: TrendingSection };

/** The pieces a page's lists show, and whether more may wait: one side's own first page of the shop, or without a side the whole store's. */
async function piecesFor(side: Side | undefined): Promise<{ products: ProductCard[]; more: boolean }> {
  if (side) {
    const shop = await loadShop("", side);
    if (shop.state === "ready") return { products: shop.page.products, more: shop.page.next_cursor !== "" };
    return { products: [], more: false };
  }
  const products = await loadProducts();
  return { products, more: products.length >= PRODUCTS_PAGE };
}

/**
 * The sections of a page, in the order Mission Control set. Products and the trending rail are loaded only when a
 * section shows them. The page keeps to one 3D hat and one trending rail, the first of each, so two heavy scenes
 * never compete (each also waits until the page has painted). People next to each other show as one grid.
 *
 * `page` is the address word of the page ("home"), empty in a draft preview. `from` and `to` draw only the sections in
 * that range of the whole list (the new store draws its opening itself), so headings, the one hat and the shop grid
 * still follow the whole page. With a `side` every list on the page holds that side's own pieces, looks and stories. `titled` says the page already shows its title, so no section takes the h1. The loaders are cached, so two lists on one page fetch each thing once.
 */
export async function SectionList({ sections, page, titled = false, notify = NOTIFY_DEFAULTS, from = 0, to = Infinity, draw = TODAY, side }: { sections: Section[]; page: string; titled?: boolean; notify?: NotifyWords; from?: number; to?: number; draw?: SectionDraw; side?: Side }) {
  if (from >= Math.min(to, sections.length)) return null;
  const needs = sectionNeeds(sections);
  const [{ products, more }, trending, looks, collections, stories] = await Promise.all([
    needs.products ? piecesFor(side) : Promise.resolve({ products: [], more: false }),
    needs.trending ? loadTrending(side) : Promise.resolve(null),
    needs.looks ? getLooks(side) : Promise.resolve([]),
    needs.collections ? loadCollections(side).then((r) => (r.state === "ready" ? r.collections : [])) : Promise.resolve<CollectionCard[]>([]),
    needs.stories ? loadStories(side).then((r) => (r.state === "ready" ? r.stories : [])) : Promise.resolve<Story[]>([]),
  ]);
  const featured = shownFeatured(sections, await featuredCards(sections, products));
  const shop = shopCards(products, new Set(featured.keys()));
  const places = sectionPlaces(sections);
  const level = (i: number) => (!titled && i === places.title ? "h1" : "h2");

  return (
    <>
      {groupPeople(sections).map((block) => {
        if (block.index < from || block.index >= to) return null;
        if (block.kind === "people") return <draw.team key={`${block.people[0].id}-${block.index}`} people={block.people} />;
        const { section: s, index: i } = block;
        const key = `${s.id}-${i}`;
        switch (s.type) {
          case "hero":
            return <draw.hero key={key} section={s} level={level(i)} hat={i === places.hat} first={i === places.hero} />;
          case "photo":
            return <draw.photo key={key} section={s} priority={i === places.priorityPhoto} />;
          case "band":
            return <draw.band key={key} products={products} />;
          case "featured":
            return <draw.featured key={key} id={s.id} card={featured.get(s.product_slug)} button={s.button_label} />;
          case "products":
            return <draw.products key={key} section={s} products={shop} fullPage={more} />;
          case "trending":
            return i === places.rail ? <draw.trending key={key} trending={trending} /> : null;
          case "text":
            return <draw.text key={key} section={s} level={level(i)} />;
          case "tiles":
            return <draw.tiles key={key} section={s} collections={collections} />;
          case "lookbook":
            return <draw.lookbook key={key} section={s} looks={looks} lead={i === places.lookbook} />;
          case "signup":
            return <SignupSection key={key} section={s} page={page} notify={notify} />;
          case "document":
            return <DocumentSection key={key} section={s} level={level(i)} />;
          case "door":
            return draw.door ? <draw.door key={key} section={s} /> : null;
          case "journal":
            return draw.journal ? <draw.journal key={key} section={s} stories={stories} /> : null;
        }
      })}
    </>
  );
}
