import { describe, expect, it } from "vitest";

import { findRedirect, redirectKey } from "./redirects";

const list = [
  { from: "/products/old-belt", to: "/products/classic-leather-belt" },
  { from: "/amazon", to: "https://www.amazon.in/stores/NORAVE" },
];

describe("redirects", () => {
  it("matches an old address the way Mission Control saves it", () => {
    expect(redirectKey("/Products//Old-Belt/")).toBe("/products/old-belt");
    expect(redirectKey("/")).toBe("/");
  });

  it("finds where an old address now leads", () => {
    expect(findRedirect("/products/old-belt", list)).toBe("/products/classic-leather-belt");
    expect(findRedirect("/PRODUCTS/old-belt/", list)).toBe("/products/classic-leather-belt");
    expect(findRedirect("/amazon", list)).toBe("https://www.amazon.in/stores/NORAVE");
  });

  it("leaves every other address alone", () => {
    expect(findRedirect("/products/classic-leather-belt", list)).toBeNull();
    expect(findRedirect("/", list)).toBeNull();
    expect(findRedirect("/products/old-belt", [])).toBeNull();
  });

  it("ignores a list entry that would lead to itself", () => {
    expect(findRedirect("/a", [{ from: "/a", to: "/A/" }])).toBeNull();
  });
});
