import { describe, expect, it } from "vitest";

import { across, lightsFor, qualityWatch } from "./window-lights";

describe("the season's lights (W3)", () => {
  it("hangs the same lights every time, so the 3D takes over from its picture without a jump", () => {
    for (const look of ["christmas", "new_year"] as const) expect(lightsFor(look, true, false)).toEqual(lightsFor(look, true, false));
  });

  it("keeps every second light when Mission Control picks Quiet", () => {
    const all = lightsFor("christmas", false, false);
    const quiet = lightsFor("christmas", false, true);
    expect(quiet).toHaveLength(Math.ceil(all.length / 2));
    expect(quiet[1]).toEqual(all[2]);
  });

  it("lets every light come down, none of them over the words on a computer", () => {
    for (const look of ["christmas", "new_year"] as const) {
      expect(lightsFor(look, false, false).every((l) => l.fall > 0 && across(l, 5.6) > 0)).toBe(true);
      expect(lightsFor(look, true, false).some((l) => across(l, 6.6) < 0)).toBe(true);
    }
  });
});

describe("the watch over the frames", () => {
  const feed = (watch: ReturnType<typeof qualityWatch>, ms: number, times: number) => Array.from({ length: times }, () => watch(ms)).filter(Boolean);

  it("steps down one at a time while the frames stay slow, and ends at the still picture", () => {
    expect(feed(qualityWatch(), 60, 100)).toEqual(["soft", "plain", "still"]);
  });

  it("forgives a computer that was busy for a moment, when asked to, and still ends at the still picture when it never gets better", () => {
    const busy = (watch: ReturnType<typeof qualityWatch>) => [1, 2, 3, 4].flatMap(() => [...feed(watch, 60, 34), ...feed(watch, 16, 130)]);
    expect(busy(qualityWatch(true))).not.toContain("still");
    expect(busy(qualityWatch())).toContain("still");
    expect(feed(qualityWatch(true), 60, 100)).toContain("still");
  });

  it("leaves a phone saving battery alone, and never counts a tab that was away", () => {
    expect(feed(qualityWatch(), 34, 300)).toEqual([]);
    expect(feed(qualityWatch(), 5000, 20)).toEqual([]);
  });
});
