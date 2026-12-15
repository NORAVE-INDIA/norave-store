import { describe, expect, it } from "vitest";

import { axis, centred, photoOfTile } from "./focus-grid";

describe("centred", () => {
  it("puts the first photo in the middle tile and keeps every photo once", () => {
    const out = centred([0, 1, 2, 3, 4, 5, 6, 7, 8], 3, 3);
    expect(out[4]).toBe(0);
    expect([...out].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(centred([0, 1, 2], 3, 1)[1]).toBe(0);
  });
});

describe("axis", () => {
  it("still fills the frame and grows the track under the lens", () => {
    const X = axis(3, 0.5, 2.2, 0.6, 300);
    expect(X(0)).toBeCloseTo(0);
    expect(X(3)).toBeCloseTo(300);
    expect(X(1) - X(0)).toBeGreaterThan(X(3) - X(2));
  });
});

describe("photoOfTile", () => {
  it("finds the photo each tile shows, so a click opens that photo", () => {
    for (const [cols, rows] of [[3, 3], [3, 2], [3, 1]]) {
      const n = cols * rows;
      const shown = centred([...Array(n).keys()], cols, rows);
      shown.forEach((photo, tile) => expect(photoOfTile(tile, n, cols, rows)).toBe(photo));
    }
  });
});
