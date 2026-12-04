import { describe, expect, it } from "vitest";

import { FIGURES, figurePoints } from "./size-figures";

describe("measuring figures", () => {
  it("draws a dot for each measurement the chart has, named by its own column", () => {
    const pts = figurePoints("full_sleeve", ["Size", "Chest (in)", "Sleeve length (in)", "Length (in)", "Shoulder (in)"]);
    expect(pts.map((p) => [p.key, p.label, p.columns])).toEqual([
      ["shoulder", "Shoulder", [4]],
      ["chest", "Chest", [1]],
      ["sleeve", "Sleeve length", [2]],
      ["length", "Length", [3]],
    ]);
    expect(pts.map((p) => p.n)).toEqual([1, 2, 3, 4]);
  });

  it("joins one measurement given in two units, and skips the size column and unknown kinds", () => {
    expect(figurePoints("hats", ["Hat size", "Head (cm)", "Head (in)"])).toMatchObject([{ key: "head", label: "Head", columns: [1, 2] }]);
    expect(figurePoints("lowers", ["Waist", "Inseam (in)"]).map((p) => p.key)).toEqual(["inseam"]);
    expect(figurePoints("other", ["Size", "Chest (in)"])).toEqual([]);
  });

  it("every kind from Mission Control has a figure, with dots inside its drawing", () => {
    for (const kind of ["hats", "caps", "boots", "belts", "full_sleeve", "half_sleeve", "vests", "lowers"]) {
      const f = FIGURES[kind];
      expect(f, kind).toBeDefined();
      for (const p of f.points) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(240);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(280);
      }
    }
  });
});
