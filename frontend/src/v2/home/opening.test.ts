import { describe, expect, it } from "vitest";

import type { Section } from "@/lib/api/sections";

import { openingOf, railAfterOpening } from "./opening";

const hero = (id: string, hat = false): Section => ({ type: "hero", id, eyebrow: "", headline: "The House", body: "", cta: null, hat });
const featured = (id: string): Section => ({ type: "featured", id, product_slug: id, button_label: "" });
const rail = (id: string): Section => ({ type: "trending", id });
const text = (id: string): Section => ({ type: "text", id, eyebrow: "", heading: "", body: "Words", cta: null, align: "left" });
const photo = (id: string): Section => ({ type: "photo", id, image: "/media/a.webp", alt: "", focus: "50% 50%", caption: "", eyebrow: "" });
const ids = (s: Section[]) => s.map((x) => x.id);

describe("the opening of the new store's home page", () => {
  it("plays a hero and the Featured pieces straight after it as one reel", () => {
    const o = openingOf([hero("h"), featured("a"), featured("b"), text("t"), featured("c")]);
    expect(o.size).toBe(3);
    expect(o.reel?.hero?.id).toBe("h");
    expect(o.reel?.featured.map((f) => f.id)).toEqual(["a", "b"]);
  });

  it("plays a run of Featured pieces at the top without a hero", () => {
    const o = openingOf([featured("a"), featured("b"), text("t")]);
    expect(o).toMatchObject({ size: 2, reel: { hero: null } });
  });

  it("keeps a hero with the hat, a lone hero or a first photo as the opening by itself", () => {
    expect(openingOf([hero("h", true), featured("a")])).toEqual({ reel: null, size: 1 });
    expect(openingOf([hero("h"), text("t")])).toEqual({ reel: null, size: 1 });
    expect(openingOf([photo("p"), featured("a")])).toEqual({ reel: null, size: 1 });
  });

  it("has no opening when the page starts with something else, or is empty", () => {
    expect(openingOf([text("t"), featured("a")])).toEqual({ reel: null, size: 0 });
    expect(openingOf([])).toEqual({ reel: null, size: 0 });
  });
});

describe("the rail right after the opening", () => {
  it("moves the first rail to just after the opening and leaves any other out", () => {
    const s = [hero("h"), featured("a"), text("t"), rail("r1"), photo("p"), rail("r2")];
    expect(ids(railAfterOpening(s, 2))).toEqual(["h", "a", "r1", "t", "p"]);
  });

  it("leaves the page as it is with no rail, or no opening", () => {
    const s = [hero("h"), text("t")];
    expect(railAfterOpening(s, 1)).toBe(s);
    const t = [text("t"), rail("r")];
    expect(railAfterOpening(t, 0)).toBe(t);
  });
});
