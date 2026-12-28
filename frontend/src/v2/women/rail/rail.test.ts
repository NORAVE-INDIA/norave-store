import { describe, expect, it } from "vitest";

import { beads } from "./curve";
import { railName } from "./foot-label";

describe("her rail", () => {
  it("hangs a long name by its first part", () => {
    expect(railName("BlackBerry Classic, Canadian model, factory unlocked")).toBe("BlackBerry Classic");
    expect(railName("Pearl Band Hat")).toBe("Pearl Band Hat");
    expect(railName(", odd")).toBe(", odd");
  });

  it("sets its pearls evenly round the frame, the first and last a gap apart", () => {
    const points = beads(0.1, 2, 2.6, -1, 1.3, 0.14, 0.2);
    const gaps = points.map((p, i) => p.distanceTo(points[(i + 1) % points.length]));
    expect(points.length).toBeGreaterThan(60);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.02);
    for (const p of points) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1.001);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(1.301);
    }
  });
});
