import { describe, expect, it } from "vitest";

import { closeOnLeft, pinOnPhone } from "./pins";

const WIDE = { width: 1600, height: 900 };

describe("where a pearl stands on a phone's slice of a wide photo", () => {
  it("moves with the slice, so it stays on the piece", () => {
    // The slice shows 67.5% of the width; held in the middle it runs from 16.25% to 83.75%.
    expect(pinOnPhone(0.5, WIDE, "50% 50%")).toBeCloseTo(0.5);
    expect(pinOnPhone(0.8, WIDE, "50% 50%")).toBeCloseTo(0.944, 2);
    // Held to the right the same pearl is nearer the middle.
    expect(pinOnPhone(0.8, WIDE, "80% 50%")).toBeCloseTo(0.8, 2);
  });

  it("is left out where the slice leaves the piece out, or cuts through it", () => {
    expect(pinOnPhone(0.1, WIDE, "50% 50%")).toBeNull();
    expect(pinOnPhone(0.82, WIDE, "50% 50%")).toBeNull();
    expect(pinOnPhone(0.82, WIDE, "100% 50%")).not.toBeNull();
  });

  it("stays put on a photo that is shown whole", () => {
    expect(pinOnPhone(0.1, { width: 800, height: 1200 }, "0% 0%")).toBe(0.1);
  });
});

describe("the close photo laid over the corner", () => {
  it("goes left only when a low pearl is on the right and none on the left", () => {
    expect(closeOnLeft([{ x: 0.8, y: 0.9 }])).toBe(true);
    expect(closeOnLeft([{ x: 0.8, y: 0.9 }, { x: 0.2, y: 0.9 }])).toBe(false);
    expect(closeOnLeft([{ x: 0.8, y: 0.3 }])).toBe(false);
    expect(closeOnLeft([])).toBe(false);
  });
});
