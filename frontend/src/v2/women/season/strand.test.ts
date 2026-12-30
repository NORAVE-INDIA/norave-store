import { describe, expect, it } from "vitest";

import { FASTEST } from "./pearl-hands";
import { graded, type Plan, plan } from "./pearl-plan";
import { grab, hangAll, lean, NO_PUSH, type Push, step, STEP, type Strand, tie } from "./strand";

const long = (s: Strand) => s.pearls.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - s.pearls[i].x, b.y - s.pearls[i].y), 0);
/** Everything as it hangs after this many seconds. */
const after = (p: Plan, seconds: number, push = NO_PUSH, strands = hangAll(p), bows = tie(p.bows)) => {
  for (let t = 0; t < seconds; t += STEP) step(strands, bows, { ...push, time: t });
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

  const strung = (s: Strand) => s.pearls.slice(1).reduce((sum, b, i) => sum + b.r + s.pearls[i].r, 0);
  /** A hand moving along this path, no faster than the real one (pearl-hands.ts), with whatever it holds. */
  const hand = (strands: Strand[], bows: ReturnType<typeof tie>, seconds: number, at: (t: number) => [number, number], more: Partial<Push> = {}, each = () => {}) => {
    let [x, y] = at(0);
    for (let t = 0; t < seconds; t += STEP) {
      const [nx, ny] = at(t);
      const k = Math.min(1, (FASTEST * STEP) / (Math.hypot(nx - x, ny - y) || 1));
      const [dx, dy] = [(nx - x) * k, (ny - y) * k];
      x += dx;
      y += dy;
      step(strands, bows, { ...NO_PUSH, time: t, x, y, hx: dx / STEP, hy: dy / STEP, ...more });
      each();
    }
  };

  it("are dragged along by a hand passing through them, and hang as before a while later", () => {
    const p = plan(390, 560, "new_year", true);
    const bows = tie(p.bows);
    const strands = after(p, 4, NO_PUSH, hangAll(p), bows);
    const free = strands.find((s) => !s.plan.to && s.plan.length > 250)!;
    const mid = free.pearls[Math.round(free.pearls.length * 0.7)];
    const [x, y] = [mid.x, mid.y];
    let most = 0;
    hand(strands, bows, 0.4, (t) => [x - 60 + t * 600, y], {}, () => (most = Math.max(most, mid.x - x)));
    expect(most).toBeGreaterThan(15);
    after(p, 6, NO_PUSH, strands, bows);
    expect(Math.abs(mid.x - x)).toBeLessThan(6);
  });

  it.each([SCREENS[0], SCREENS[2], SCREENS[4]])("follow a hand that holds them on %s, never stretch however it pulls, and settle when let go", (_, w, h, centred) => {
    const p = plan(w, h, "christmas", centred);
    const start = after(p, 3).map((s) => s.pearls.at(-1)!.y);
    // One of each: a curve between two bows, a long strand and its jewel, a charm on another strand, and a bow.
    const one = (test: (s: Plan["strands"][number]) => boolean, along: number) => ({ i: p.strands.findIndex((s) => !s.far && test(s)), along });
    const targets = [one((s) => !!s.to, 0.5), one((s) => !s.to && s.length > 90, 0.5), one((s) => !s.to && s.length > 90, 1), one((s) => "strand" in s.from, 1)].filter((t) => t.i >= 0);
    for (const { i, along } of [...targets, { i: -1, along: 0 }]) {
      const bows = tie(p.bows);
      const strands = after(p, 3, NO_PUSH, hangAll(p), bows);
      const pearl = i < 0 ? 0 : Math.round((strands[i].pearls.length - 1) * along);
      const [x, y] = i < 0 ? [bows[-1 - i].x, bows[-1 - i].y] : [strands[i].pearls[pearl].x, strands[i].pearls[pearl].y];
      const hold = { ...(i < 0 ? { bow: -1 - i } : { strand: i, pearl }), dx: 0, dy: 0, firm: true };
      // Taking hold changes nothing by itself.
      hand(strands, bows, 0.05, () => [x, y], { hold });
      if (i >= 0) expect(Math.abs(strands[i].pearls[pearl].y - y)).toBeLessThan(2);
      let worst = 0;
      // All over the opening and far past every edge, faster and faster.
      hand(strands, bows, 1.8, (t) => [x + Math.sin(t * t * 9) * w * 0.8, y + (1 - Math.cos(t * 4)) * h * 0.6], { hold }, () => {
        for (const s of strands) worst = Math.max(worst, long(s) / strung(s));
      });
      expect(worst, `strand ${i} at ${along}`).toBeLessThan(1.35);
      for (const b of bows) expect(Math.hypot(b.x - b.home.x, b.y - b.home.y)).toBeLessThan(b.width * 0.8);
      after(p, 6, NO_PUSH, strands, bows);
      strands.forEach((s, n) => {
        expect(Math.abs(s.pearls.at(-1)!.y - start[n])).toBeLessThan(8);
        expect(Math.abs(long(s) / strung(s) - 1)).toBeLessThan(0.04);
      });
    }
  }, 30_000);

  it("are thrown about by a phone shaken hard, without stretching, and hang as before afterwards", () => {
    const p = plan(390, 560, "new_year", true);
    const bows = tie(p.bows);
    const strands = after(p, 4, NO_PUSH, hangAll(p), bows);
    const free = strands.find((s) => !s.plan.to && s.plan.length > 250)!;
    const { x, y } = free.pearls.at(-1)!;
    let most = 0;
    let worst = 0;
    for (let t = 0; t < 1.5; t += STEP) {
      // Four times a second from side to side, and a little up and down.
      step(strands, bows, { ...NO_PUSH, time: t, shakeX: 3500 * Math.sin(t * 25), shakeY: 1500 * Math.sin(t * 31) });
      most = Math.max(most, Math.abs(free.pearls.at(-1)!.x - x));
      for (const s of strands) worst = Math.max(worst, long(s) / strung(s));
    }
    expect(most).toBeGreaterThan(25);
    expect(worst).toBeLessThan(1.35);
    after(p, 7, NO_PUSH, strands, bows);
    expect(Math.hypot(free.pearls.at(-1)!.x - x, free.pearls.at(-1)!.y - y)).toBeLessThan(12);
  });

  it("take the strand they hang from along, and turn the jewel after the string", () => {
    const p = plan(1280, 650, "christmas", false);
    const bows = tie(p.bows);
    const strands = after(p, 4, NO_PUSH, hangAll(p), bows);
    const i = strands.findIndex((s) => "strand" in s.plan.from);
    const from = strands[i].plan.from as { strand: number; along: number };
    const parent = strands[from.strand];
    const knot = parent.pearls[Math.round(from.along * (parent.pearls.length - 1))];
    const y = knot.y;
    const end = strands[i].pearls.at(-1)!;
    const hold = { strand: i, pearl: strands[i].pearls.length - 1, dx: 0, dy: 0, firm: true };
    const [x0, y0] = [end.x, end.y];
    hand(strands, bows, 0.6, (t) => [x0 + t * 40, y0 + t * 120], { hold });
    expect(knot.y).toBeGreaterThan(y + 4);
    let turned = 0;
    after(p, 1, NO_PUSH, strands, bows);
    for (let t = 0; t < 1; t += STEP) {
      step(strands, bows, { ...NO_PUSH, time: t });
      turned = Math.max(turned, Math.abs(strands[i].tip.a));
    }
    expect(turned).toBeGreaterThan(0.01);
  });

  it("are found under a hand: a bow over a jewel, a jewel over a string, and nothing in the open", () => {
    const p = plan(390, 560, "christmas", true);
    const bows = tie(p.bows);
    const strands = after(p, 4, NO_PUSH, hangAll(p), bows);
    expect(grab(strands, bows, bows[1].x, bows[1].y, 10)).toMatchObject({ bow: 1, firm: true });
    const i = strands.findIndex((s) => s.plan.jewel === "lamp");
    const end = strands[i].pearls.at(-1)!;
    expect(grab(strands, bows, end.x, end.y + 18, 10)).toMatchObject({ strand: i, pearl: strands[i].pearls.length - 1, firm: true });
    const b = strands[i].pearls[Math.round(strands[i].pearls.length * 0.6)];
    expect(grab(strands, bows, b.x, b.y, 10)).toMatchObject({ firm: false });
    expect(grab(strands, bows, 195, 400, 10)).toBeNull();
  });
});
