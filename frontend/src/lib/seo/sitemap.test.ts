import { describe, expect, it } from "vitest";

import { buildSitemapEntries, collectSlugs } from "./sitemap";

describe("buildSitemapEntries", () => {
  it("lists home and every product with absolute urls", () => {
    const urls = buildSitemapEntries({ siteUrl: "https://norave.example", slugs: ["a-b", "c"], hasContact: false }).map((e) => e.url);
    expect(urls).toEqual(["https://norave.example/", "https://norave.example/shop", "https://norave.example/products/a-b", "https://norave.example/products/c"]);
  });
  it("adds contact only when the site has contact details", () => {
    const urls = buildSitemapEntries({ siteUrl: "https://norave.example/", slugs: [], hasContact: true }).map((e) => e.url);
    expect(urls).toEqual(["https://norave.example/", "https://norave.example/contact"]);
  });
});

describe("buildSitemapEntries with content pages", () => {
  it("lists published pages after the products", () => {
    const urls = buildSitemapEntries({ siteUrl: "https://norave.example", slugs: ["a"], hasContact: false, pageSlugs: ["our-story", "care"] }).map((e) => e.url);
    expect(urls).toEqual(["https://norave.example/", "https://norave.example/shop", "https://norave.example/products/a", "https://norave.example/pages/our-story", "https://norave.example/pages/care"]);
  });
  it("lists no pages when none are given", () => {
    expect(buildSitemapEntries({ siteUrl: "https://norave.example", slugs: [], hasContact: false }).map((e) => e.url)).toEqual(["https://norave.example/"]);
  });
});

describe("collectSlugs", () => {
  it("follows the cursor until it is empty", async () => {
    const pages: Record<string, { products: { slug: string }[]; next_cursor: string }> = {
      "": { products: [{ slug: "a" }, { slug: "b" }], next_cursor: "x" },
      x: { products: [{ slug: "c" }], next_cursor: "" },
    };
    const calls: string[] = [];
    const slugs = await collectSlugs(async (cursor) => {
      calls.push(cursor);
      return pages[cursor];
    });
    expect(slugs).toEqual(["a", "b", "c"]);
    expect(calls).toEqual(["", "x"]);
  });
  it("stops on a repeating cursor and drops duplicate slugs", async () => {
    const slugs = await collectSlugs(async () => ({ products: [{ slug: "a" }], next_cursor: "same" }));
    expect(slugs).toEqual(["a"]);
  });
});

describe("product photos in the sitemap", () => {
  it("lists each product's largest photo with its page, and nothing for a product without one", async () => {
    const images = new Map<string, string>();
    const sources = [{ src: "https://media.example/a/320.webp", width: 320 }, { src: "https://media.example/a/1280.webp", width: 1280 }];
    const changed = new Map<string, string>();
    const slugs = await collectSlugs(async () => ({ products: [{ slug: "a", image: { sources }, updated_at: "2026-12-04T01:00:00Z" }, { slug: "b", image: null }], next_cursor: "" }), images, changed);
    const entries = buildSitemapEntries({ siteUrl: "https://norave.example", slugs, hasContact: false, images, changed });
    expect(entries.find((e) => e.url.endsWith("/products/a"))?.lastModified).toBe("2026-12-04T01:00:00Z");
    expect(entries.find((e) => e.url.endsWith("/products/b"))).not.toHaveProperty("lastModified");
    expect(entries.find((e) => e.url.endsWith("/products/a"))?.images).toEqual(["https://media.example/a/1280.webp"]);
    expect(entries.find((e) => e.url.endsWith("/products/b"))).not.toHaveProperty("images");
  });
});
