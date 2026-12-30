import { describe, expect, it } from "vitest";

import { pageEvents } from "./analytics";

describe("pageEvents", () => {
  it("names the product, the collection and the search a page is about", () => {
    expect(pageEvents("/products/ranch-belt", "")).toEqual([{ name: "product_view", props: { slug: "ranch-belt" } }]);
    expect(pageEvents("/collections/cowboy-hats", "")).toEqual([{ name: "collection_view", props: { slug: "cowboy-hats" } }]);
    expect(pageEvents("/search", " belt ")).toEqual([{ name: "search", props: { q: "belt" } }]);
    expect(pageEvents("/shop", "")).toEqual([{ name: "shop_view", props: {} }]);
    expect(pageEvents("/women/shop", "")).toEqual([{ name: "shop_view", props: {} }]);
  });
  it("is nothing for other pages and odd addresses", () => {
    expect(pageEvents("/search", "")).toEqual([]);
    expect(pageEvents("/", "")).toEqual([]);
    expect(pageEvents("/products/a/b", "")).toEqual([]);
    expect(pageEvents("/collections", "")).toEqual([]);
  });
});
