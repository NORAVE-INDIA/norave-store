import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { duration, ease, spring } from "./motion";

describe("the new store's motion rules (Phase 19b)", () => {
  it("answers every touch within 0.3 seconds", () => {
    for (const [name, s] of Object.entries(duration)) expect(s, name).toBeLessThanOrEqual(0.3);
  });

  it("leaves faster than it arrives", () => {
    expect(duration.sheetOut).toBeLessThan(duration.sheetIn);
  });

  it("keeps springs calm: no bounce in the shop, a touch on the dock", () => {
    for (const [name, s] of Object.entries(spring)) expect(s.bounce, name).toBeLessThanOrEqual(0.1);
  });

  it("moves the card's photo to the page on the same time and curve in the CSS as here", () => {
    const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8");
    expect(css).toContain(`animation-duration: ${duration.cardToPage * 1000}ms;`);
    expect(css).toContain(`animation-timing-function: cubic-bezier(${ease.drawer.join(", ")});`);
  });
});
