import { describe, expect, it } from "vitest";

import { photoAt } from "./product-page-body";

describe("photoAt", () => {
  it("reads ?photo= counted from 1 and falls back to the first photo", () => {
    expect(photoAt("3", 9)).toBe(2);
    expect(photoAt("1", 9)).toBe(0);
    for (const bad of [undefined, "", "0", "10", "-2", "2.5", "abc", ["2", "3"], "0003"]) expect(photoAt(bad, 9)).toBe(0);
  });
});
