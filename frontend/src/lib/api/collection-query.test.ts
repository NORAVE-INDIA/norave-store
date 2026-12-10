import { describe, expect, it } from "vitest";

import { cleanSearch, collectionsLabel, DEFAULT_QUERY, filterCount, hasFilters, paramsOf, queryString, readQuery, toggle } from "./collection-query";

describe("readQuery", () => {
  it("reads the picks from the page address", () => {
    expect(readQuery({ sort: "price_asc", size: ["M", "L"], colour: "Black", available: "1", offers: "true" })).toEqual({
      sort: "price_asc",
      sizes: ["M", "L"],
      colours: ["Black"],
      available: true,
      offers: true,
    });
  });
  it("drops anything odd, so a hand edited address never breaks the page", () => {
    expect(readQuery({ sort: "cheapest", size: ["", " ", "x".repeat(41), "M", "M"], available: "yes", offers: "2" })).toEqual({
      sort: "featured",
      sizes: ["M"],
      colours: [],
      available: false,
      offers: false,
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
    const q = { sort: "price_desc" as const, sizes: ["S", "M"], colours: ["Tan brown"], available: true, offers: true };
    const s = queryString(q, { cursor: "abc", limit: 24 });
    expect(s).toBe("sort=price_desc&size=S&size=M&colour=Tan+brown&available=1&offers=1&cursor=abc&limit=24");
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
