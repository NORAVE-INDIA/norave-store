import { describe, expect, it } from "vitest";

import { duration, spring } from "./motion";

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
});
