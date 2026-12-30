import { type Bow, graded, type Hook, type Plan, type StrandPlan } from "./pearl-plan";

/**
 * How her strands of pearls, their jewels and the bows they are tied to move: they hang, a hand going past drags them
 * along, and whatever is taken hold of follows it as far as its string allows and swings when let go.
 */

/** Many small steps with a little tightening each, or a long string stretches like elastic. */
export const STEP = 1 / 240;
export type Pearl = { x: number; y: number; px: number; py: number; r: number };
export type Strand = {
  plan: StrandPlan;
  pearls: Pearl[];
  seed: number;
  /** How the jewel on its end is turned (0 is straight down) and how fast it turns: it has a weight of its own, so it lags and wobbles. */
  tip: { a: number; v: number };
  /** The pearl a hand holds, and where. */
  pin: { pearl: number; x: number; y: number } | null;
};
/** A bow as it is now: where it was tied, how fast it moves and turns, and how hard a strand held too far pulls it. */
export type Tied = Bow & { home: { x: number; y: number }; vx: number; vy: number; swing: number; spin: number; pull: { x: number; y: number } };
/** What a hand has hold of, and how far from its middle it took it. `firm` is a bow or a jewel: a thing to pick up, not a string in passing. */
export type Grip = ({ bow: number } | { strand: number; pearl: number }) & { dx: number; dy: number; firm: boolean };
/** What moves the strands. */
export type Push = {
  time: number;
  /** Where the hand is (the pointer or a finger), its speed, and how wide it touches. */
  x: number;
  y: number;
  hx: number;
  hy: number;
  touch: number;
  hold: Grip | null;
  /** The air it moves around it, which reaches further. */
  vx: number;
  vy: number;
  scroll: number;
  /** The phone itself shaken or tipped: how everything is thrown, beside its own weight. */
  shakeX: number;
  shakeY: number;
  /** How far the bows still have to come down (0 is in place). */
  lift: (x: number) => number;
};
export const NO_PUSH: Push = { time: 0, x: -9999, y: 0, hx: 0, hy: 0, touch: 22, hold: null, vx: 0, vy: 0, scroll: 0, shakeX: 0, shakeY: 0, lift: () => 0 };

export const GRAVITY = 1400;
/** How much of its own speed a pearl keeps each step, so a strand comes to rest within a second or so. */
const KEEP = 0.9932;
const TIGHTEN = 5;
/** A held string, and one hung on it, is thrown about harder and needs more. */
const TIGHTEN_HELD = 16;
/** Each tightening goes a little past what it needs, which settles a long string far sooner. Much more and it flies apart. */
const PAST = 1.6;
const REACH = 130;
/** How much of the hand's speed a pearl under its middle takes on each step. */
const DRAG = 0.09;
/** How much a strand hung on another one pulls it along. */
const TUG = 0.1;
/** The most a long string is longer as it hangs than its pearls side by side. */
const LOOSE = 1.025;

export const tie = (bows: Bow[]): Tied[] => bows.map((b) => ({ ...b, home: { x: b.x, y: b.y }, vx: 0, vy: 0, swing: 0, spin: 0, pull: { x: 0, y: 0 } }));

const pearlOf = ({ pearls }: Strand, along: number) => Math.round(along * (pearls.length - 1));

function place(hook: Hook, bows: Bow[], strands: Strand[], lift: Push["lift"]): [number, number] {
  if ("bow" in hook) {
    const { x, y } = bows[hook.bow];
    return [x + (hook.aside ?? 0), y - lift(x)];
  }
  if ("x" in hook) return [hook.x, hook.y - lift(hook.x)];
  const s = strands[hook.strand];
  const p = s.pearls[pearlOf(s, hook.along)];
  return [p.x, p.y];
}

/** The strands as they hang before anything has moved them, or already on their way down at `speed` pixels a second. */
export function hangAll({ bows, strands: plans }: Plan, lift: Push["lift"] = NO_PUSH.lift, speed: (x: number) => number = () => 0): Strand[] {
  const out: Strand[] = [];
  plans.forEach((p, i) => {
    const radii = graded(p.length, p.small, p.large);
    const [ax, ay] = place(p.from, bows, out, lift);
    const [bx, by] = p.to ? place(p.to, bows, out, lift) : [ax, ay + p.length];
    const sag = p.to ? Math.sqrt(Math.max(0, (p.length / Math.hypot(bx - ax, by - ay) - 1) * 0.375)) * (bx - ax) : 0;
    const pearls = radii.map((r, k) => {
      const t = k / Math.max(1, radii.length - 1);
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t + sag * 4 * t * (1 - t);
      return { x, y, px: x, py: y - speed(x) * STEP, r };
    });
    out.push({ plan: p, pearls, seed: i * 1.7, tip: { a: 0, v: 0 }, pin: null });
  });
  return out;
}

/** What is under a hand here, the bows first as they lie on top, then the jewels, then the nearest pearl. `slop` is how far beside a string still counts. */
export function grab(strands: Strand[], bows: Tied[], x: number, y: number, slop: number): Grip | null {
  for (let i = bows.length - 1; i >= 0; i--) {
    const b = bows[i];
    if (Math.abs(x - b.x) < b.width * 0.46 && y > b.y - b.width * 0.34 && y < b.y + b.width * 0.6) return { bow: i, dx: x - b.x, dy: y - b.y, firm: true };
  }
  let best: Grip | null = null;
  let near = Infinity;
  strands.forEach(({ plan: p, pearls, tip }, strand) => {
    if (p.far) return;
    const end = pearls[pearls.length - 1];
    if (p.jewel) {
      // The nearest point of the line down its middle.
      const [ux, uy] = [-Math.sin(tip.a), Math.cos(tip.a)];
      const down = Math.min(p.size! * 1.6, Math.max(0, (x - end.x) * ux + (y - end.y) * uy));
      const d = Math.hypot(x - end.x - ux * down, y - end.y - uy * down);
      // A jewel is chosen before any string beside it.
      if (d < p.size! / 2 + slop * 0.4 && d - 1000 < near) {
        near = d - 1000;
        best = { strand, pearl: pearls.length - 1, dx: x - end.x, dy: y - end.y, firm: true };
      }
    }
    pearls.forEach((b, pearl) => {
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < b.r + slop && d < near) {
        near = d;
        best = { strand, pearl, dx: x - b.x, dy: y - b.y, firm: false };
      }
    });
  });
  return best;
}

/** As far towards this point as the pearl's string lets it go. A strand it hangs from comes along, and a bow feels the pull. */
function reach(strands: Strand[], bows: Tied[], at: number, pearl: number, x: number, y: number, lift: Push["lift"]): [number, number] {
  const s = strands[at];
  const { from, to } = s.plan;
  // Its length as it hangs now, or a long curve would jump the moment it is touched.
  const long = (a: number, b: number) => {
    let strung = 0;
    let now = 0;
    for (let i = a; i < b; i++) {
      const [p, q] = [s.pearls[i], s.pearls[i + 1]];
      strung += p.r + q.r;
      now += Math.hypot(q.x - p.x, q.y - p.y);
    }
    return Math.min(strung * LOOSE, Math.max(strung, now));
  };
  const ends = [{ hook: from, length: long(0, pearl) }, ...(to ? [{ hook: to, length: long(pearl, s.pearls.length - 1) }] : [])].map(({ hook, length }) => {
    let [ax, ay] = place(hook, bows, strands, lift);
    const far = Math.hypot(x - ax, y - ay);
    if (far > length) {
      const [ux, uy] = [(x - ax) / far, (y - ay) / far];
      if ("bow" in hook) {
        bows[hook.bow].pull.x += ux * (far - length);
        bows[hook.bow].pull.y += uy * (far - length);
      } else if ("strand" in hook) [ax, ay] = reach(strands, bows, hook.strand, pearlOf(strands[hook.strand], hook.along), x - ux * length, y - uy * length, lift);
    }
    return { ax, ay, length };
  });
  // Inside both circles its two ends allow: a few turns between them find the nearest such point.
  for (let n = 0; n < 8; n++) {
    for (const { ax, ay, length } of ends) {
      const far = Math.hypot(x - ax, y - ay);
      if (far <= length) continue;
      x = ax + ((x - ax) * length) / far;
      y = ay + ((y - ay) * length) / far;
    }
  }
  s.pin = { pearl, x, y };
  return [x, y];
}

/** Gives way like a pulled ribbon: at first with the hand, and never further than `most`. */
const give = (x: number, y: number, most: number): [number, number] => {
  const far = Math.hypot(x, y);
  const k = far ? (most * Math.tanh(far / most)) / far : 0;
  return [x * k, y * k];
};

/** The bows: held, pulled by a strand or brushed, and back on their knots like a spring. */
function moveBows(strands: Strand[], bows: Tied[], push: Push): void {
  bows.forEach((b, i) => {
    const held = push.hold && "bow" in push.hold && push.hold.bow === i ? push.hold : null;
    const [gx, gy] = held ? give(push.x - held.dx - b.home.x, push.y - held.dy - b.home.y, b.width * 0.5) : give(b.pull.x, b.pull.y, b.width * 0.16);
    b.pull.x = b.pull.y = 0;
    const [stiff, calm] = held ? [900, 42] : [420, 9];
    b.vx += ((b.home.x + gx - b.x) * stiff - b.vx * calm + push.shakeX) * STEP;
    b.vy += ((b.home.y + gy - b.y) * stiff - b.vy * calm + push.shakeY) * STEP;
    b.x += b.vx * STEP;
    b.y += b.vy * STEP;
    const near = Math.max(0, 1 - Math.hypot(push.x - b.x, push.y - b.y) / 160);
    const turned = (b.x - b.home.x) * 0.014;
    b.spin += (-60 * (b.swing - turned) - 5 * b.spin + push.scroll * 0.0022 - push.shakeX * 0.0022 + near * push.vx * 0.0012 + 0.05 * Math.sin(push.time * 0.8 + i * 2)) * STEP;
    b.swing += b.spin * STEP;
  });
  // A string between two bows is only so long: pull one away and the other has to follow.
  for (const { plan: p } of strands) {
    if (!p.to || !("bow" in p.from) || !("bow" in p.to)) continue;
    const [a, b] = [bows[p.from.bow], bows[p.to.bow]];
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    const over = (far - p.length * 0.995) / far / 2;
    if (over <= 0) continue;
    const [mx, my] = [(b.x - a.x) * over, (b.y - a.y) * over];
    a.x += mx;
    a.y += my;
    b.x -= mx;
    b.y -= my;
    a.vx += mx / STEP;
    a.vy += my / STEP;
    b.vx -= mx / STEP;
    b.vy -= my / STEP;
  }
}

/** The way a free strand's end points, for the jewel that hangs on it: 0 is straight down. */
export function lean({ pearls }: Strand): number {
  const b = pearls[pearls.length - 1];
  const a = pearls[Math.max(0, pearls.length - 4)];
  return b === a ? 0 : Math.atan2(a.x - b.x, b.y - a.y);
}

/** Moves everything on by one step: gravity, a breath of air, the hand going past or holding on, and the page being scrolled. */
export function step(strands: Strand[], bows: Tied[], push: Push): void {
  const dt2 = STEP * STEP;
  for (const s of strands) s.pin = null;
  const { hold } = push;
  if (hold && "strand" in hold) reach(strands, bows, hold.strand, hold.pearl, push.x - hold.dx, push.y - hold.dy, push.lift);
  moveBows(strands, bows, push);
  const moving = push.hx !== 0 || push.hy !== 0;

  for (const s of strands) {
    const { pearls, plan: p, tip, pin } = s;
    const last = pearls.length - 1;
    const [hx, hy] = place(p.from, bows, strands, push.lift);
    // The air slows a pearl's own swing only, never the way down it makes with what it hangs from.
    const cx = (hx - pearls[0].x) * (1 - KEEP);
    const cy = (hy - pearls[0].y) * (1 - KEEP);
    const touched = moving && !p.far && !pin;
    for (let i = 0; i <= last; i++) {
      const b = pearls[i];
      let ax = 24 * Math.sin(push.time * 0.6 + b.x * 0.004 + s.seed) + 12 * Math.sin(push.time * 1.37 + s.seed * 2) + push.shakeX;
      let ay = GRAVITY + push.scroll + push.shakeY;
      const near = (b.x - push.x) ** 2 + (b.y - push.y) ** 2;
      if (near < REACH * REACH) {
        const f = (1 - Math.sqrt(near) / REACH) ** 2;
        ax += push.vx * f;
        ay += push.vy * f * 0.5;
      }
      let x = b.x + (b.x - b.px) * KEEP + cx + ax * dt2;
      let y = b.y + (b.y - b.py) * KEEP + cy + ay * dt2;
      if (touched) {
        // The hand on the pearl itself, or on the body of the jewel under the last one.
        const jewel = i === last && p.jewel ? p.size! : 0;
        const wide = push.touch + b.r + jewel * 0.5;
        const d2 = jewel ? (b.x - Math.sin(tip.a) * jewel * 0.8 - push.x) ** 2 + (b.y + Math.cos(tip.a) * jewel * 0.8 - push.y) ** 2 : near;
        if (d2 < wide * wide) {
          const grip = DRAG * (1 - d2 / (wide * wide));
          x += (push.hx * STEP - (b.x - b.px)) * grip;
          y += (push.hy * STEP - (b.y - b.py)) * grip;
          if (jewel) tip.v -= (push.hx / jewel) * grip * 0.5;
        }
      }
      b.px = b.x;
      b.py = b.y;
      b.x = x;
      b.y = y;
    }
    const to = p.to && place(p.to, bows, strands, push.lift);
    const parent = "strand" in p.from ? strands[p.from.strand] : null;
    const knot = parent && "strand" in p.from ? parent.pearls[pearlOf(parent, p.from.along)] : null;
    const turns = pin || parent?.pin ? TIGHTEN_HELD : TIGHTEN;
    for (let k = 0; k < turns; k++) {
      pearls[0].x = knot ? knot.x : hx;
      pearls[0].y = knot ? knot.y : hy;
      if (to) [pearls[last].x, pearls[last].y] = to;
      if (pin) {
        pearls[pin.pearl].x = pin.x;
        pearls[pin.pearl].y = pin.y;
      }
      // Every other time from the far end, so a long string is as tight at its middle as at its ends.
      for (let n = 0; n < last; n++) {
        const i = k % 2 ? last - 1 - n : n;
        const a = pearls[i];
        const b = pearls[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const far = Math.sqrt(dx * dx + dy * dy) || 1; // Math.hypot is many times slower, and this runs most
        const off = (far - a.r - b.r) / far;
        // A tied or held pearl stays where it is, and the pearl a jewel hangs from is heavy.
        const wa = i === 0 || i === pin?.pearl ? 0 : 1;
        const wb = i + 1 === pin?.pearl || (i + 1 === last && to) ? 0 : i + 1 === last && p.jewel ? 0.2 : 1;
        if (i === 0 && knot && !parent?.pin) {
          knot.x += dx * off * TUG;
          knot.y += dy * off * TUG;
        }
        if (wa + wb === 0) continue;
        const share = (PAST * off) / (wa + wb);
        a.x += dx * share * wa;
        a.y += dy * share * wa;
        b.x -= dx * share * wb;
        b.y -= dy * share * wb;
      }
    }
    if (p.jewel) {
      const off = tip.a - lean(s);
      // Round the short way, should it ever go over the top.
      tip.v += (-170 * (off - 2 * Math.PI * Math.round(off / (2 * Math.PI))) - 4.5 * tip.v) * STEP;
      tip.a += tip.v * STEP;
    }
  }
}
