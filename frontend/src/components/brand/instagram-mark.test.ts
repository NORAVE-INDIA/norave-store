import { describe, expect, it } from "vitest";

import { isInstagram } from "./instagram-mark";

describe("isInstagram", () => {
  it("knows Instagram links, and only them", () => {
    expect(isInstagram("https://www.instagram.com/norave.india")).toBe(true);
    expect(isInstagram("https://instagram.com/norave.india")).toBe(true);
    expect(isInstagram("https://notinstagram.com/x")).toBe(false);
    expect(isInstagram("https://wa.me/123")).toBe(false);
    expect(isInstagram("not a link")).toBe(false);
  });
});
