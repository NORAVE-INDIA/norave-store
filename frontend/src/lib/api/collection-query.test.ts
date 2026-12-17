import { describe, expect, it } from "vitest";

import { cleanSearch, type CollectionQuery, collectionsLabel, DEFAULT_QUERY, filterCount, hasFilters, menuWithShop, paramsOf, queryString, readQuery, toggle } from "./collection-query";

describe("readQuery", () => {
  it("reads the picks from the page address", () => {
    expect(readQuery({ sort: "price_asc", size: ["M", "L"], colour: "Black", available: "1", offers: "true" })).toEqual({
      sort: "price_asc",
      sizes: ["M", "L"],
      colours: ["Black"],
      available: true,
      offers: true,
      minPrice: null,
      maxPrice: null,
      states: [],
      discount: 0,
    });
  });
  it("reads a price span, the sell states and a discount, and turns a span the wrong way round", () => {
    expect(readQuery({ min_price: "5000", max_price: "1000", state: ["notify", "ready", "soon", "ready"], discount: "25" })).toMatchObject({
      minPrice: 1000,
      maxPrice: 5000,
      states: ["ready", "notify"],
      discount: 25,
    });
    expect(readQuery({ min_price: "-1", max_price: "1.5", discount: "91" })).toMatchObject({ minPrice: null, maxPrice: null, discount: 0 });
    expect(readQuery({ min_price: "0", max_price: "x", discount: "0" })).toMatchObject({ minPrice: null, maxPrice: null, discount: 0 });
  });
  it("drops anything odd, so a hand edited address never breaks the page", () => {
    expect(readQuery({ sort: "cheapest", size: ["", " ", "x".repeat(41), "M", "M"], available: "yes", offers: "2" })).toEqual({
      sort: "featured",
      sizes: ["M"],
      colours: [],
      available: false,
      offers: false,
      minPrice: null,
      maxPrice: null,
      states: [],
      discount: 0,
    });
  });
  it("keeps at most twelve sizes", () => {
    expect(readQuery({ size: Array.from({ length: 20 }, (_, i) => String(i)) }).sizes).toHaveLength(12);
  });
});

describe("queryString", () => {
  it("leaves the defaults out", () => {
    expect(queryString(DEFAULT_QUERY)).toBe("");
  });
  it("writes the picks in one order and reads back the same", () => {
    const q: CollectionQuery = {
      sort: "price_desc",
      sizes: ["S", "M"],
      colours: ["Tan brown"],
      available: true,
      offers: true,
      minPrice: 1000,
      maxPrice: 5000,
      states: ["ready", "preorder"],
      discount: 25,
    };
    const s = queryString(q, { cursor: "abc", limit: 24 });
    expect(s).toBe(
      "sort=price_desc&size=S&size=M&colour=Tan+brown&available=1&offers=1&min_price=1000&max_price=5000&state=ready&state=preorder&discount=25&cursor=abc&limit=24",
    );
    expect(readQuery(paramsOf(new URLSearchParams(s)))).toEqual(q);
  });
});

describe("filters", () => {
  it("counts the filters that are on and toggles a value", () => {
    expect(hasFilters(DEFAULT_QUERY)).toBe(false);
    expect(hasFilters({ ...DEFAULT_QUERY, sort: "price_asc" })).toBe(false);
    expect(filterCount({ ...DEFAULT_QUERY, sizes: ["M"], available: true })).toBe(2);
    expect(hasFilters({ ...DEFAULT_QUERY, offers: true })).toBe(true);
    expect(filterCount({ ...DEFAULT_QUERY, offers: true, available: true })).toBe(1);
    // The price span counts once, each sell state once, a discount once.
    expect(filterCount({ ...DEFAULT_QUERY, minPrice: 1000, maxPrice: 5000, states: ["ready", "notify"], discount: 10 })).toBe(4);
    expect(hasFilters({ ...DEFAULT_QUERY, maxPrice: 5000 })).toBe(true);
    expect(toggle(["M"], "M")).toEqual([]);
    expect(toggle(["M"], "L")).toEqual(["M", "L"]);
  });
});

describe("cleanSearch", () => {
  it("trims, joins spaces and stops at a hundred and sixty characters", () => {
    expect(cleanSearch("  brown   belt ")).toBe("brown belt");
    expect([...cleanSearch("ä".repeat(200))]).toHaveLength(160);
  });
});

describe("collectionsLabel", () => {
  it("uses the owner's own label for a link to every collection", () => {
    expect(collectionsLabel({ nav: [{ label: "Shop", href: "/collections" }], footer: { columns: [], social: [], note: "" } })).toBe("Shop");
    expect(
      collectionsLabel({ nav: [], footer: { columns: [{ title: "Shop", links: [{ label: "All pieces", href: "/collections" }] }], social: [], note: "" } }),
    ).toBe("All pieces");
    expect(collectionsLabel(null)).toBe("Collections");
  });
});

describe("menuWithShop", () => {
  const footer = { columns: [], social: [], note: "" };
  const lookbook = { label: "Lookbook", href: "/lookbook" };

  it("puts the way into the shop first when the menu has none, named as the footer names it", () => {
    const named = { columns: [{ title: "Store", links: [{ label: "Every piece", href: "/shop" }] }], social: [], note: "" };
    expect(menuWithShop({ nav: [lookbook], footer })).toEqual([{ label: "Shop", href: "/shop" }, lookbook]);
    expect(menuWithShop({ nav: [lookbook], footer: named })[0]).toEqual({ label: "Every piece", href: "/shop" });
  });

  it("leaves a menu that already has it, and Deals is not the shop", () => {
    const nav = [lookbook, { label: "All", href: "/shop" }];
    expect(menuWithShop({ nav, footer })).toBe(nav);
    expect(menuWithShop({ nav: [{ label: "Deals", href: "/shop?offers=1" }], footer })).toHaveLength(2);
  });
});
