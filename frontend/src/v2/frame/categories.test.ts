import { describe, expect, it } from "vitest";

import { isHere } from "./categories";

describe("isHere: which category word is underlined", () => {
  it.each([
    ["/pages/lookbook", "/pages/lookbook", true],
    ["/collections/hats/ranch", "/collections/hats", true],
    ["/collections/hats", "/collections/hats/", true],
    ["/shop", "/shop?sort=price", true],
    ["/collections/hats-two", "/collections/hats", false],
    ["/shop", "/", false],
    ["/", "/", true],
    ["/shop", "https://www.amazon.in/stores/norave", false],
  ])("on %s, the link %s is lit: %s", (path, href, lit) => {
    expect(isHere(path, href)).toBe(lit);
  });
});
