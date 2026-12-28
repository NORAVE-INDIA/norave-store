import { describe, expect, it } from "vitest";

import type { CollectionPage } from "@/lib/api/collections";

import { collectionJsonLd } from "./json-ld";
import { isMissingPage, pageToCheck } from "./missing-page";
import { buildSitemapEntries } from "./sitemap";

describe("collection pages that do not exist", () => {
  it("picks the page of every collection, and one collection by its slug", () => {
    expect(pageToCheck("/collections")).toEqual({ kind: "collections" });
    expect(pageToCheck("/collections/")).toEqual({ kind: "collections" });
    expect(pageToCheck("/collections/cowboy-hats")).toEqual({ kind: "collection", slug: "cowboy-hats" });
    expect(pageToCheck("/collections/a/b")).toBeNull();
  });
  it("a collection is missing only when the store API says 404", async () => {
    const paths: string[] = [];
    const ask = async (path: string) => {
      paths.push(path);
      return { status: 404, body: {} };
    };
    expect(await isMissingPage("/collections/gone", ask)).toBe(true);
    expect(paths).toEqual(["/v1/collections/gone?limit=1"]);
    expect(await isMissingPage("/collections/real", async () => ({ status: 200, body: {} }))).toBe(false);
    expect(await isMissingPage("/collections/real", async () => ({ status: 503, body: {} }))).toBe(false);
    expect(await isMissingPage("/collections/real", async () => null)).toBe(false);
  });
  it("the page of every collection is missing only while the store has none", async () => {
    expect(await isMissingPage("/collections", async () => ({ status: 200, body: { collections: [] } }))).toBe(true);
    expect(await isMissingPage("/collections", async () => ({ status: 200, body: { collections: [{ slug: "a" }] } }))).toBe(false);
    expect(await isMissingPage("/collections", async () => ({ status: 503, body: {} }))).toBe(false);
    expect(await isMissingPage("/collections", async () => null)).toBe(false);
  });
});

describe("collections in the sitemap", () => {
  it("lists the page of every collection and each collection after contact", () => {
    const urls = buildSitemapEntries({ siteUrl: "https://norave.example", slugs: ["belt"], hasContact: true, collectionSlugs: ["hats", "belts"] }).map((e) => e.url);
    expect(urls).toEqual([
      "https://norave.example/",
      "https://norave.example/contact",
      "https://norave.example/collections",
      "https://norave.example/collections/hats",
      "https://norave.example/collections/belts",
      "https://norave.example/shop",
      "https://norave.example/products/belt",
    ]);
  });
  it("leaves the collections out when there are none", () => {
    expect(buildSitemapEntries({ siteUrl: "https://norave.example", slugs: [], hasContact: false, collectionSlugs: [] }).map((e) => e.url)).toEqual([
      "https://norave.example/",
    ]);
  });
});

describe("collectionJsonLd", () => {
  const page: CollectionPage = {
    collection: { slug: "hats", name: "Cowboy hats", description: "Felt **hats** for the ranch.", seo_title: "", seo_description: "", cover: null, can_join: false },
    products: [{ slug: "ranch-hat", name: "Ranch hat", price_paise: 349900, mrp_paise: null, image: null, hover_image: null, stock: "in_stock", sell_state: "ready" }],
    next_cursor: "",
    total: 1,
    sizes: [],
    colours: [],
    price_min_paise: 349900,
    price_max_paise: 349900,
    states: ["ready"],
    discounts: [],
    other_side: 0,
  };
  it("builds a collection page holding its list of pieces", () => {
    expect(collectionJsonLd(page, "https://shop.example/")).toEqual({
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Cowboy hats",
      url: "https://shop.example/collections/hats",
      description: "Felt hats for the ranch.",
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: 1,
        itemListElement: [{ "@type": "ListItem", position: 1, url: "https://shop.example/products/ranch-hat", name: "Ranch hat" }],
      },
    });
  });
});
