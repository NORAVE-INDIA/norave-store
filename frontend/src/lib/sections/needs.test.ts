import { describe, expect, it } from "vitest";

import type { Section } from "@/lib/api/sections";
import { fixtureCard } from "@/test/fixtures";

import { sectionNeeds, shownFeatured, shopCards } from "./needs";

const band: Section = { id: "b", type: "band" };
const text: Section = { id: "t", type: "text", eyebrow: "", heading: "", body: "x", cta: null, align: "left" };
const hero: Section = { id: "h", type: "hero", eyebrow: "", headline: "Hi", body: "", cta: null, hat: false };
const featured = (slug: string, id = slug): Section => ({ id, type: "featured", product_slug: slug, button_label: "" });
const products: Section = { id: "p", type: "products", heading: "", layout: "grid", view_all: "" };
const trending: Section = { id: "tr", type: "trending" };

describe("sectionNeeds", () => {
  it("needs nothing for words and pictures only", () => {
    expect(sectionNeeds([hero, text])).toEqual({ products: false, trending: false, looks: false, collections: false, stories: false });
  });
  it("needs products for a band, featured or products section", () => {
    expect(sectionNeeds([band]).products).toBe(true);
    expect(sectionNeeds([featured("a")]).products).toBe(true);
    expect(sectionNeeds([products]).products).toBe(true);
  });
  it("needs the rail only for a trending section", () => {
    expect(sectionNeeds([trending])).toEqual({ products: false, trending: true, looks: false, collections: false, stories: false });
    // The categories load only for a category tiles section.
    expect(sectionNeeds([{ id: "t", type: "tiles", heading: "", view_all: "" }]).collections).toBe(true);
  });
});

describe("the women's sections", () => {
  it("need the stories for a journal, and nothing for the door, which carries its own photo", () => {
    expect(sectionNeeds([{ id: "j", type: "journal", heading: "", view_all: "" }]).stories).toBe(true);
    expect(sectionNeeds([{ id: "d", type: "door", eyebrow: "", heading: "", button_label: "", image: "/media/a.webp", alt: "", focus: "50% 50%" } as Section])).toEqual(sectionNeeds([]));
  });
});

describe("shownFeatured", () => {
  const a = fixtureCard({ slug: "a" });
  const noPhoto = fixtureCard({ slug: "b", image: null });
  it("maps each featured slug to its card, only when the card has a photo", () => {
    const m = shownFeatured([featured("a"), featured("b"), featured("c")], new Map([["a", a], ["b", noPhoto]]));
    expect([...m.keys()]).toEqual(["a"]);
  });
});

describe("shopCards", () => {
  it("removes every featured product from the shop grid", () => {
    const cards = [fixtureCard({ slug: "a" }), fixtureCard({ slug: "b" }), fixtureCard({ slug: "c" })];
    expect(shopCards(cards, new Set(["b"])).map((c) => c.slug)).toEqual(["a", "c"]);
  });
  it("keeps every card when none is featured", () => {
    expect(shopCards([fixtureCard({ slug: "a" })], new Set())).toHaveLength(1);
  });
});
