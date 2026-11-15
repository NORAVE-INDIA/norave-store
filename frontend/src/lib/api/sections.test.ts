import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { homeSchema, pageListSchema, pageSchema, parseSections } from "./sections";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://media.example.test/"));
afterEach(() => vi.unstubAllEnvs());

const ok = (raw: unknown[]) => parseSections(raw);

describe("parseSections", () => {
  it("parses every type the store API sends", () => {
    const rows = [
      { id: "a", type: "hero", eyebrow: "New", headline: "Western wear", body: "Hello", cta: { label: "Shop", href: "/products" }, hat: true },
      { id: "b", type: "band" },
      { id: "c", type: "featured", product_slug: "test-belt" },
      { id: "d", type: "products", heading: "All" },
      { id: "e", type: "trending" },
      { id: "f", type: "photo", image: "https://media.example.test/a.jpg", alt: "Hat", focus: "30% 40%", caption: "Cap" },
      { id: "g", type: "text", heading: "Story", body: "Words", align: "center" },
    ];
    const out = ok(rows);
    expect(out.map((s) => s.type)).toEqual(["hero", "band", "featured", "products", "trending", "photo", "text"]);
    expect(out[0]).toMatchObject({ hat: true, cta: { label: "Shop", href: "/products" } });
    expect(out[5]).toMatchObject({ focus: "30% 40%" });
  });

  it("keeps a lookbook section and the products layout", () => {
    const [look, list, weird, bare] = ok([
      { id: "l", type: "lookbook", heading: "Looks" },
      { id: "p1", type: "products", heading: "All", layout: "list" },
      { id: "p2", type: "products", heading: "All", layout: "mosaic" },
      { id: "p3", type: "products" },
    ]);
    expect(look).toMatchObject({ type: "lookbook", heading: "Looks" });
    expect(list).toMatchObject({ layout: "list" });
    expect(weird).toMatchObject({ layout: "grid" });
    expect(bare).toMatchObject({ layout: "grid", heading: "" });
  });

  it("fills the fields the API leaves out", () => {
    const [hero, photo, text] = ok([
      { id: "a", type: "hero", headline: "Hi" },
      { id: "f", type: "photo", image: "/media/x.jpg" },
      { id: "g", type: "text", body: "x", align: "weird" },
    ]);
    expect(hero).toMatchObject({ eyebrow: "", body: "", hat: false, cta: null });
    expect(photo).toMatchObject({ alt: "", focus: "50% 50%", caption: "" });
    expect(text).toMatchObject({ align: "left", heading: "", eyebrow: "" });
  });

  it("drops a bad row and keeps the others in order", () => {
    const out = ok([
      { id: "1", type: "band" },
      { id: "2", type: "hero" },
      { id: "3", type: "mystery" },
      "nope",
      null,
      { id: "4", type: "featured", product_slug: "Bad Slug" },
      { id: "5", type: "text", body: "  " },
      { id: "6", type: "trending" },
    ]);
    expect(out.map((s) => s.id)).toEqual(["1", "6"]);
  });

  it("returns nothing for a list that is not a list", () => {
    expect(parseSections(undefined)).toEqual([]);
    expect(parseSections({})).toEqual([]);
  });

  it.each([
    ["backslash host", "/\\evil.com"],
    ["protocol relative", "//x.test"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:text/html,hi"],
    ["http", "http://x.test"],
    ["padded", " /products"],
  ])("drops a button with an unsafe link (%s) but keeps the section", (_n, href) => {
    const [s] = ok([{ id: "a", type: "hero", headline: "Hi", cta: { label: "Go", href } }]);
    expect(s).toMatchObject({ type: "hero", cta: null });
  });

  it("keeps https, mailto and site path links", () => {
    for (const href of ["/products", "https://x.test/a", "mailto:a@b.co"]) {
      const [s] = ok([{ id: "a", type: "text", body: "x", cta: { label: "Go", href } }]);
      expect(s).toMatchObject({ cta: { href } });
    }
  });

  it.each([
    ["other host", "https://evil.test/a.jpg"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:image/png;base64,AAAA"],
    ["http on the media host", "http://media.example.test/a.jpg"],
    ["media host with user", "https://u@media.example.test/a.jpg"],
    ["lookalike", "https://media.example.test.evil.test/a.jpg"],
    ["path up", "/media/../secret"],
    ["protocol relative", "//media.example.test/a.jpg"],
    ["not under media", "/other/a.jpg"],
    ["empty", ""],
  ])("drops a photo with a bad image (%s)", (_n, image) => {
    expect(ok([{ id: "a", type: "photo", image }])).toEqual([]);
  });

  it("accepts a photo on the media host or a media path", () => {
    expect(ok([{ id: "a", type: "photo", image: "https://MEDIA.example.test/a.jpg" }, { id: "b", type: "photo", image: "/media/a.jpg" }])).toHaveLength(2);
  });

  it("only allows media paths when no media host is set", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "");
    expect(ok([{ id: "a", type: "photo", image: "https://media.example.test/a.jpg" }, { id: "b", type: "photo", image: "/media/a.jpg" }])).toHaveLength(1);
  });

  it("follows a plain http media host on a development machine", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "http://localhost:9000");
    expect(ok([{ id: "a", type: "photo", image: "http://localhost:9000/a.jpg" }, { id: "b", type: "photo", image: "https://localhost:9000/a.jpg" }])).toHaveLength(1);
  });
});

describe("document sections", () => {
  it("keeps the heading, a real day and the body, and drops a bad day or an empty body", () => {
    expect(
      ok([
        { id: "d1", type: "document", heading: "Privacy", updated: "2026-11-16", body: "## Part\nWords" },
        { id: "d2", type: "document", heading: "Terms", updated: "16 Nov 2026", body: "Words" },
        { id: "d3", type: "document", heading: "Empty", body: "  " },
      ]),
    ).toEqual([
      { id: "d1", type: "document", heading: "Privacy", updated: "2026-11-16", body: "## Part\nWords" },
      { id: "d2", type: "document", heading: "Terms", updated: "", body: "Words" },
    ]);
  });
});

describe("answer schemas", () => {
  it("homeSchema drops bad rows", () => {
    const r = homeSchema.parse({ sections: [{ id: "1", type: "band" }, { id: "2", type: "nope" }] });
    expect(r.sections).toHaveLength(1);
  });

  it("homeSchema accepts no sections", () => {
    expect(homeSchema.parse({ sections: [] }).sections).toEqual([]);
  });

  it("pageSchema carries the seo and sections", () => {
    const p = pageSchema.parse({ id: "p", slug: "about", title: "About", seo: { title: "", description: "d" }, sections: [{ id: "1", type: "text", body: "Hi" }] });
    expect(p.sections).toHaveLength(1);
    expect(p.seo.description).toBe("d");
  });

  it("pageListSchema drops a bad page", () => {
    const r = pageListSchema.parse({ pages: [{ id: "p", slug: "about", title: "About", seo: { title: "", description: "" } }, { id: "q" }] });
    expect(r.pages.map((p) => p.slug)).toEqual(["about"]);
  });
});

describe("the person section", () => {
  it("keeps a person with a portrait from the library", () => {
    const [p] = ok([{ id: "p", type: "person", heading: "Simran Dhindsa", eyebrow: "Partner", body: "A few **words**.", image: "https://media.example.test/s.webp", alt: "Simran", focus: "40% 20%" }]);
    expect(p).toMatchObject({ type: "person", heading: "Simran Dhindsa", eyebrow: "Partner", image: "https://media.example.test/s.webp", focus: "40% 20%" });
  });
  it("drops a portrait from anywhere else but keeps the person, and leaves out a person with no name", () => {
    const out = ok([
      { id: "a", type: "person", heading: "Harman Dhindsa", image: "https://elsewhere.example/h.webp" },
      { id: "b", type: "person", heading: "   " },
      { id: "c", type: "person", heading: "Akashdeep Singh" },
    ]);
    expect(out.map((s) => s.id)).toEqual(["a", "c"]);
    expect(out[0]).toMatchObject({ image: "", eyebrow: "", body: "", focus: "50% 50%" });
  });
});
