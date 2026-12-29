import { describe, expect, it } from "vitest";

import { closedHomeRobots, listDescription, pageSearch, plainDescription, productSearch, shareImages, siteDescription, socialMetadata } from "./meta";

describe("plainDescription", () => {
  it("turns Markdown into plain words", () => {
    expect(plainDescription("# Belt\n\nA **full grain** belt with a [brass buckle](https://x.co).\n\n- Hand stitched\n- Lasts")).toBe(
      "Belt A full grain belt with a brass buckle. Hand stitched Lasts",
    );
  });
  it("keeps a short text whole", () => {
    expect(plainDescription("Soft wool felt hat.")).toBe("Soft wool felt hat.");
  });
  it("cuts a long text at a whole word near 155 characters and adds an ellipsis", () => {
    const long = "word ".repeat(60).trim();
    const out = plainDescription(long);
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out.length).toBeGreaterThan(140);
    expect(out.endsWith("…")).toBe(true);
    expect(out.slice(0, -1).split(" ").every((w) => w === "word")).toBe(true);
  });
  it("never breaks a long word in half", () => {
    const out = plainDescription(`${"a".repeat(150)} supercalifragilistic ${"b".repeat(30)}`);
    expect(out).toBe(`${"a".repeat(150)}…`);
  });
  it("is empty for empty or markup only text", () => {
    expect(plainDescription("")).toBe("");
    expect(plainDescription("  \n ")).toBe("");
  });
  it("drops raw HTML tags and keeps the words", () => {
    expect(plainDescription("Hello <b>there</b>")).toBe("Hello there");
  });
});

describe("productSearch", () => {
  const product = { name: "Classic Leather Belt", description: "A **full grain** belt.", seo_title: "", seo_description: "" };

  it("uses the search title and description written in Mission Control", () => {
    expect(productSearch({ ...product, seo_title: " Leather belt for men ", seo_description: "Hand burnished edges." })).toEqual({ title: "Leather belt for men", description: "Hand burnished edges." });
  });

  it("falls back to the name and a plain text description", () => {
    expect(productSearch(product)).toEqual({ title: "Classic Leather Belt", description: "A full grain belt." });
  });
});

describe("shareImages", () => {
  const image = (alt: string, widths: number[]) => ({
    alt,
    width: 2000,
    height: 1000,
    sources: widths.map((width) => ({ width, src: `https://cdn.x/p-${width}.jpg` })),
  });
  it("uses the first photo, picking the size nearest 1200 wide, with its alt", () => {
    expect(shareImages([image("Belt front", [400, 800, 1200, 1600]), image("Back", [800])])).toEqual([
      { url: "https://cdn.x/p-1200.jpg", width: 1200, height: 600, alt: "Belt front" },
    ]);
  });
  it("takes the largest when none reaches 1200", () => {
    expect(shareImages([image("", [400, 800])])[0]).toMatchObject({ url: "https://cdn.x/p-800.jpg", width: 800 });
  });
  it("is empty with no photo", () => {
    expect(shareImages([])).toEqual([]);
  });
});

describe("socialMetadata", () => {
  it("builds Open Graph and a large Twitter card when there is an image", () => {
    const m = socialMetadata({ siteName: "NORAVE", title: "Belt", description: "d", url: "/products/belt", images: [{ url: "https://i/x.jpg", alt: "a" }] });
    expect(m.openGraph).toMatchObject({ siteName: "NORAVE", locale: "en_IN", type: "website", title: "Belt", description: "d", url: "/products/belt" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Belt", images: [{ url: "https://i/x.jpg", alt: "a" }] });
  });
  it("leaves a product page's kind to its product tags, so the page never says two", () => {
    const m = socialMetadata({ siteName: "NORAVÉ", title: "Belt", description: "", url: "/products/belt", images: [], product: true });
    expect(m.openGraph).not.toHaveProperty("type");
  });
  it("uses a plain summary card without an image", () => {
    const m = socialMetadata({ siteName: "NORAVE", title: "Home", description: "", url: "/", images: [] });
    expect(m.twitter).toMatchObject({ card: "summary" });
    expect(m.openGraph?.description).toBeUndefined();
  });
});

describe("siteDescription", () => {
  const site = (description: string, headline = "The House of **Western** Couture", body = "Hats, belts and boots.") => ({ seo: { description }, home: { headline, body } });
  it("uses what the owner wrote for search", () => {
    expect(siteDescription(site("  Western wear, made with care.  "))).toBe("Western wear, made with care.");
  });
  it("falls back to the home headline and text in plain words", () => {
    expect(siteDescription(site(""))).toBe("The House of Western Couture. Hats, belts and boots.");
  });
  it("keeps the headline's own ending", () => {
    expect(siteDescription(site("", "Made with care!", "Hats."))).toBe("Made with care! Hats.");
  });
  it("uses the headline alone when the home text is empty", () => {
    expect(siteDescription(site("", "NORAVE", ""))).toBe("NORAVE");
  });
  it("treats a blank search description as empty and cuts a long home text near 155 characters", () => {
    const out = siteDescription(site("   ", "NORAVE", "word ".repeat(80)));
    expect(out.startsWith("NORAVE. word word")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out.endsWith("…")).toBe(true);
  });
});

describe("listDescription", () => {
  it("names the collections, or only the lead when there are none", () => {
    expect(listDescription("Every piece from NORAVÉ", [{ name: "Belts" }, { name: "Bags and wallets" }])).toBe("Every piece from NORAVÉ: Belts, Bags and wallets.");
    expect(listDescription("Every piece from NORAVÉ", [])).toBe("Every piece from NORAVÉ.");
  });
});

describe("pageSearch", () => {
  const base = { title: "Our story", seo: { title: "", description: "" }, sections: [] as never[] };
  const text = (body: string) => ({ id: "t", type: "text" as const, eyebrow: "", heading: "", body, cta: null, align: "left" as const });
  it("uses what the owner wrote for search", () => {
    expect(pageSearch({ ...base, seo: { title: "About NORAVE", description: "Made slowly." } })).toEqual({ title: "About NORAVE", description: "Made slowly." });
  });
  it("falls back to the page title and a plain cut of the first text section", () => {
    const sections = [{ id: "b", type: "band" as const }, text("**Hand stitched** boots.\n\nSecond."), text("Later text.")];
    expect(pageSearch({ ...base, sections })).toEqual({ title: "Our story", description: "Hand stitched boots. Second." });
  });
  it("has no description when there is no text section", () => {
    expect(pageSearch(base)).toEqual({ title: "Our story", description: "" });
  });
  it("treats blank search fields as empty", () => {
    expect(pageSearch({ ...base, seo: { title: "  ", description: " " }, sections: [text("Hello.")] })).toEqual({ title: "Our story", description: "Hello." });
  });  it("uses a document's first words when the page has no text section", () => {
    const doc = { id: "d", type: "document" as const, heading: "Privacy", updated: "", body: "We keep **little**.\n\n## What we keep\n\nA number." };
    expect(pageSearch({ ...base, sections: [doc] }).description).toBe("We keep little. What we keep A number.");
  });
});

describe("closedHomeRobots", () => {
  it("lets search engines list the home page while the store is opening soon, over the layout's noindex", () => {
    expect(closedHomeRobots("coming_soon")).toEqual({ index: true, follow: true });
  });
  it("leaves the layout's rule alone when open or back shortly", () => {
    expect(closedHomeRobots("open")).toBeUndefined();
    expect(closedHomeRobots("maintenance")).toBeUndefined();
  });
});
