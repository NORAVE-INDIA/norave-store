import { describe, expect, it } from "vitest";

import type { Site } from "@/lib/api/site";

import { legacyHomeSections } from "./legacy";

const home = (over: Partial<Site["home"]> = {}): Site["home"] => ({ eyebrow: "New season", headline: "Western wear", body: "Quiet leather.", cta: { label: "Shop", href: "/products" }, ...over });

const types = (s: { type: string }[]) => s.map((x) => x.type);

describe("legacyHomeSections", () => {
  // Today's home page, top to bottom: HomeIntro (words and hat, then the photo), Ticker, FeaturedProduct,
  // ProductGrid, then the trending rail.
  it("is today's home order, with the photo when the home has one", () => {
    const withPhoto = home({ hero: { image: "https://media.example.test/h.jpg", alt: "Hat", focus: "20% 30%" } });
    expect(types(legacyHomeSections(withPhoto, "test-belt"))).toEqual(["hero", "photo", "band", "featured", "products", "trending"]);
  });

  it("leaves out the photo and the featured product when there are none", () => {
    expect(types(legacyHomeSections(home()))).toEqual(["hero", "band", "products", "trending"]);
  });

  it("carries the home words into the hero, with the hat", () => {
    const [hero] = legacyHomeSections(home());
    expect(hero).toMatchObject({ type: "hero", eyebrow: "New season", headline: "Western wear", body: "Quiet leather.", hat: true, cta: { label: "Shop", href: "/products" } });
  });

  it("puts the eyebrow, words and focus on the photo like the old home did", () => {
    const s = legacyHomeSections(home({ hero: { image: "https://media.example.test/h.jpg", alt: "Hat", focus: "20% 30%" } }));
    expect(s[1]).toMatchObject({ type: "photo", image: "https://media.example.test/h.jpg", alt: "Hat", focus: "20% 30%", eyebrow: "New season", caption: "Quiet leather." });
  });

  it("uses the middle when the photo has no focus, and no caption for an empty body", () => {
    const s = legacyHomeSections(home({ body: "  ", hero: { image: "https://media.example.test/h.jpg", alt: "" } }));
    expect(s[1]).toMatchObject({ focus: "50% 50%", caption: "" });
  });

  it("shows the home with no words at all (a home made of sections only, none published)", () => {
    const [hero] = legacyHomeSections(home({ eyebrow: "", headline: "", body: "", cta: null }));
    expect(hero).toMatchObject({ headline: "", cta: null });
  });

  it("gives every section its own id", () => {
    const s = legacyHomeSections(home({ hero: { image: "https://media.example.test/h.jpg", alt: "" } }), "a");
    expect(new Set(s.map((x) => x.id)).size).toBe(s.length);
  });
});

describe("legacyHomeSections title", () => {
  it("falls back to the given title when the headline is empty, so the page keeps a heading", () => {
    const [hero] = legacyHomeSections(home({ headline: "" }), undefined, "NORAVE");
    expect(hero).toMatchObject({ headline: "NORAVE" });
  });

  it("keeps the published headline when there is one", () => {
    const [hero] = legacyHomeSections(home(), undefined, "NORAVE");
    expect(hero).toMatchObject({ headline: "Western wear" });
  });

  it("gives the shop grid its old anchor", () => {
    const s = legacyHomeSections(home());
    expect(s.find((x) => x.type === "products")?.id).toBe("shop");
  });
});
