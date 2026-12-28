import { describe, expect, it } from "vitest";

import { graded, hangAll, lean, NO_PUSH, type Plan, plan, step, STEP, type Strand } from "./strand";

const long = (s: Strand) => s.pearls.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - s.pearls[i].x, b.y - s.pearls[i].y), 0);
/** Everything as it hangs after this many seconds. */
const after = (p: Plan, seconds: number, push = NO_PUSH, strands = hangAll(p)) => {
  for (let t = 0; t < seconds; t += STEP) step(strands, p.bows, { ...push, time: t });
  return strands;
};
const SCREENS = [
  ["a computer", 1280, 650, false],
  ["a wide screen", 1920, 900, false],
  ["a phone", 390, 560, true],
  ["a small phone", 320, 560, true],
  ["an opening without the hat", 1280, 420, true],
] as const;

describe("her strands of pearls", () => {
  it("are strung small at the clasp and larger in the middle, and fill their length", () => {
    const r = graded(300, 2.5, 5);
    expect(r.reduce((a, b) => a + b * 2, 0)).toBeCloseTo(300, 0);
    expect(Math.max(...r)).toBeGreaterThan(r[0] * 1.5);
  });

  it.each(SCREENS)("hang on %s without stretching, inside the opening", (_, w, h, centred) => {
    for (const look of ["christmas", "new_year"] as const) {
      const p = plan(w, h, look, centred);
      for (const s of after(p, 4)) {
        const strung = s.pearls.slice(1).reduce((sum, b, i) => sum + b.r + s.pearls[i].r, 0);
        expect(Math.abs(long(s) / strung - 1)).toBeLessThan(0.04);
        const end = s.pearls[s.pearls.length - 1];
        expect(end.y).toBeLessThan(h);
        if (s.plan.jewel) expect(Math.abs(lean(s))).toBeLessThan(0.2);
      }
    }
  });

  it("keep the words clear on a computer: over them nothing hangs lower than the small lamps", () => {
    const p = plan(1280, 650, "christmas", false);
    const low = after(p, 4).flatMap((s) => s.pearls.filter((b) => b.x > 100 && b.x < 500).map((b) => b.y + (b === s.pearls.at(-1) ? (s.plan.size ?? 0) * 1.8 : 0)));
    expect(Math.max(...low)).toBeLessThan(184);
  });

  it.each([[768, 364], [1024, 492], [1280, 620], [1440, 700], [1920, 940]])("leave a headline as wide as its column clear on a %ipx screen", (w, column) => {
    const p = plan(w, 650, "new_year", false);
    const beside = after(p, 4).filter((s) => !s.plan.to && "bow" in s.plan.from && s.plan.from.bow === 1);
    expect(beside).toHaveLength(3);
    for (const s of beside) for (const b of s.pearls) expect(b.x - (s.plan.size ?? 0) / 2).toBeGreaterThan(column);
  });

  it("are pushed by the pointer and come back to rest", () => {
    const p = plan(1280, 650, "christmas", false);
    const rest = after(p, 4);
    const free = rest.findIndex((s) => !s.plan.to && s.pearls.length > 30);
    const end = () => rest[free].pearls.at(-1)!;
    const [x, y] = [end().x, end().y];
    after(p, 0.2, { ...NO_PUSH, x, y, vx: 3000 }, rest);
    expect(end().x - x).toBeGreaterThan(8);
    after(p, 5, NO_PUSH, rest);
    expect(Math.abs(end().x - x)).toBeLessThan(6);
  });
});
