import { describe, expect, it, vi } from "vitest";

import type { Section } from "@/lib/api/sections";

vi.mock("@/lib/api/products-load", () => ({ loadProducts: vi.fn(async () => []), loadProduct: vi.fn() }));
vi.mock("@/lib/api/trending", () => ({ loadTrending: vi.fn(async () => null) }));
vi.mock("@/lib/api/looks", () => ({ getLooks: vi.fn(async () => []) }));
vi.mock("@/lib/api/collections-load", () => ({ loadCollections: vi.fn(async () => ({ state: "ready", collections: [] })) }));

import { HeroSection } from "./hero-section";
import { type SectionDraw, SectionList } from "./section-list";

const SECTIONS: Section[] = [
  { type: "hero", id: "h", eyebrow: "", headline: "The House", body: "", cta: null, hat: true },
  { type: "photo", id: "p", image: "https://cdn.example/a.webp", alt: "", focus: "50% 50%", caption: "", eyebrow: "" },
  { type: "text", id: "t", eyebrow: "", heading: "Our story", body: "", cta: null, align: "left" },
];

type Drawn = { type: unknown; props: Record<string, unknown> };
const drawn = async (draw?: SectionDraw) => ((await SectionList({ sections: SECTIONS, page: "home", draw })) as { props: { children: Drawn[] } }).props.children;

describe("SectionList", () => {
  it("draws the hero, photo and text with the renderers it is given, with the hat and heading level", async () => {
    const draw = { hero: vi.fn(), photo: vi.fn(), text: vi.fn() } as unknown as SectionDraw;
    const [hero, photo, text] = await drawn(draw);
    expect(hero.type).toBe(draw.hero);
    expect(hero.props).toMatchObject({ level: "h1", hat: true });
    expect(photo.type).toBe(draw.photo);
    expect(text.type).toBe(draw.text);
    expect(text.props).toMatchObject({ level: "h2" });
  });

  it("draws today's sections when given none", async () => {
    const [hero] = await drawn();
    expect(hero.type).toBe(HeroSection);
  });
});
