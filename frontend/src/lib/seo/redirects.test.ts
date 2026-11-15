import { describe, expect, it } from "vitest";

import { findRedirect, redirectKey, safeTarget } from "./redirects";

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

  it("follows a chain in one step and gives up on a loop", () => {
    expect(findRedirect("/a", [{ from: "/a", to: "/b" }, { from: "/b", to: "/c" }])).toBe("/c");
    expect(findRedirect("/a", [{ from: "/a", to: "/b" }, { from: "/b", to: "/a" }])).toBeNull();
  });

  it("never sends anyone to another site by a double slash", () => {
    expect(findRedirect("/x", [{ from: "/x", to: "//evil.example/x" }])).toBeNull();
    expect(findRedirect("/x", [{ from: "/x", to: "/\\evil.example" }])).toBeNull();
  });
});

describe("safeTarget, hidden characters", () => {
  it.each(["/\t/evil.example", "/\n/evil.example", "/products/hat\u0000", "https://evil.example\r\n"])("refuses %j", (to) => {
    expect(safeTarget(to)).toBe(false);
  });

  it("still takes a plain store path and an https address", () => {
    expect(safeTarget("/products/ranch-hat?utm_source=instagram")).toBe(true);
    expect(safeTarget("https://www.instagram.com/norave.india")).toBe(true);
    expect(safeTarget("/old page")).toBe(true);
  });
});
