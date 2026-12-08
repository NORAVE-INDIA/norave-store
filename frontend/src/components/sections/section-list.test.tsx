import { describe, expect, it, vi } from "vitest";

import type { Section } from "@/lib/api/sections";

vi.mock("@/lib/api/products-load", () => ({ loadProducts: vi.fn(async () => []), loadProduct: vi.fn(async () => ({ state: "missing" })) }));
vi.mock("@/lib/api/trending", () => ({ loadTrending: vi.fn(async () => null) }));
vi.mock("@/lib/api/looks", () => ({ getLooks: vi.fn(async () => []) }));
vi.mock("@/lib/api/collections-load", () => ({ loadCollections: vi.fn(async () => ({ state: "ready", collections: [] })) }));

import { HeroSection } from "./hero-section";
import { type SectionDraw, SectionList } from "./section-list";

const SECTIONS: Section[] = [
  { type: "hero", id: "h", eyebrow: "", headline: "The House", body: "", cta: null, hat: true },
  { type: "photo", id: "p", image: "https://cdn.example/a.webp", alt: "", focus: "50% 50%", caption: "", eyebrow: "" },
  { type: "text", id: "t", eyebrow: "", heading: "Our story", body: "", cta: null, align: "left" },
  { type: "products", id: "s", heading: "Shop", layout: "grid", view_all: "" },
  { type: "tiles", id: "c", heading: "", view_all: "" },
  { type: "band", id: "b" },
  { type: "featured", id: "f", product_slug: "belt", button_label: "" },
  { type: "lookbook", id: "l", heading: "" },
  { type: "trending", id: "r" },
  { type: "person", id: "m", heading: "Harman Dhindsa", eyebrow: "", body: "", image: "", alt: "", focus: "50% 50%" },
];

type Drawn = { type: unknown; props: Record<string, unknown> };
const drawn = async (draw?: SectionDraw) => ((await SectionList({ sections: SECTIONS, page: "home", draw })) as { props: { children: Drawn[] } }).props.children;

describe("SectionList", () => {
  it("draws every section it is given a renderer for, with the hat and heading level", async () => {
    const draw = { hero: vi.fn(), photo: vi.fn(), text: vi.fn(), products: vi.fn(), tiles: vi.fn(), band: vi.fn(), featured: vi.fn(), team: vi.fn(), lookbook: vi.fn(), trending: vi.fn() } as unknown as SectionDraw;
    const [hero, photo, text, products, tiles, band, featured, lookbook, trending, team] = await drawn(draw);
    expect(hero.type).toBe(draw.hero);
    expect(hero.props).toMatchObject({ level: "h1", hat: true });
    expect(photo.type).toBe(draw.photo);
    expect(text.type).toBe(draw.text);
    expect(text.props).toMatchObject({ level: "h2" });
    expect([products.type, tiles.type, band.type, featured.type, lookbook.type, trending.type, team.type]).toEqual([draw.products, draw.tiles, draw.band, draw.featured, draw.lookbook, draw.trending, draw.team]);
  });

  it("draws today's sections when given none", async () => {
    const [hero] = await drawn();
    expect(hero.type).toBe(HeroSection);
  });
});
