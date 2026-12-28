/**
 * The women's side colour: the bottle's blush and turquoise, stirred into each other like dye in water.
 *
 * Two large pools stand on opposite sides of the screen, blush on one and turquoise on the other. The pair turns around
 * the middle to a new angle picked at random, rests a moment and picks another, so the blush goes top right, top left,
 * bottom left, bottom right in no order. Two smaller pools do the mixing: a turquoise one wanders inside the blush and a
 * blush one inside the turquoise. The whole picture is then stirred, each swirl bent by the one before it, so long
 * fingers of one colour run into the other. The colours only ever come from one ramp taken off the bottle.
 *
 * Painted on a tiny canvas the browser stretches over the page (its own smoothing is the blur), so there is
 * no WebGL and little for a phone to heat up on. It stops when the tab is hidden, off screen or held still.
 */

const SIZE = 96;
/** What the page stretches: the small painting drawn up once with the browser's best smoothing, so no grid shows. */
const SHOWN = 384;
const FRAME_MS = 1000 / 30;
const TAU = Math.PI * 2;

type Stop = [at: number, hex: string];
export type Ramp = readonly Stop[];

/** Day: the bottle as it is, its frosted cap down to its base. */
export const DAY: Ramp = [
  [0, "#fccfdc"],
  [0.16, "#f9bfd1"],
  [0.36, "#e9bcd6"],
  [0.5, "#c8bfe0"],
  [0.63, "#9cc5e0"],
  [0.77, "#66c6d9"],
  [0.9, "#30b9cc"],
  [1, "#12afc6"],
];

/** Night: the bottle after dark, a rose light and a teal light that meet in plum and indigo. */
export const NIGHT: Ramp = [
  [0, "#8c3b58"],
  [0.16, "#6b2947"],
  [0.34, "#451d40"],
  [0.5, "#271a3c"],
  [0.66, "#14243f"],
  [0.84, "#0a4152"],
  [1, "#0b5f71"],
];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSRGB = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** OKLab, so the blush never turns grey on its way to turquoise. */
function lab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function rgb([L, a, b]: number[]): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const out = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return out.map((v) => Math.min(255, Math.max(0, toSRGB(v) * 255))) as [number, number, number];
}

/** The ramp as 512 ready colours. */
function table(ramp: Ramp): Float32Array {
  const out = new Float32Array(512 * 3);
  const labs = ramp.map(([at, hex]) => [at, lab(hex)] as const);
  for (let i = 0; i < 512; i++) {
    const t = i / 511;
    const k = Math.max(1, labs.findIndex(([at]) => at >= t));
    const [a, A] = labs[k - 1];
    const [b, B] = labs[k];
    const u = (t - a) / (b - a);
    out.set(rgb(A.map((v, j) => v + (B[j] - v) * u)), i * 3);
  }
  // Round the corners where one stop hands over to the next, or each shows as a faint line across the page.
  const soft = new Float32Array(out.length);
  const reach = 28;
  for (let i = 0; i < 512; i++)
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += out[Math.min(511, Math.max(0, i + k)) * 3 + c];
      soft[i * 3 + c] = sum / (reach * 2 + 1);
    }
  return soft;
}

const DAY_TABLE = table(DAY);
const NIGHT_TABLE = table(NIGHT);

/** Under one step of colour, added before a dot is rounded: without it a slow gradient shows as faint upright lines. */
const SCATTER = Float32Array.from({ length: SIZE * SIZE * 4 }, () => Math.random() - 0.5);

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const between = (a: number, b: number) => a + Math.random() * (b - a);

/** One move: from an angle and reach to the next, over its own time, then a short rest. */
type Move = { from: number; to: number; reachFrom: number; reachTo: number; t: number; takes: number; rests: number };

function nextMove(angle: number, reach: number): Move {
  // At least a sixth of a turn and at most a little over half, either way, so the blush always lands somewhere new.
  const turn = between(TAU / 6, TAU * 0.58) * (Math.random() < 0.5 ? -1 : 1);
  return { from: angle, to: angle + turn, reachFrom: reach, reachTo: between(0.42, 0.72), t: 0, takes: between(10, 15) * (0.6 + (Math.abs(turn) / TAU) * 1.1), rests: between(0.4, 1.6) };
}

export type Field = { night: (on: boolean) => void; still: (on: boolean) => void; stop: () => void };

/** Paints the field on `canvas` until stopped. `still` holds the colours where they are. */
export function startField(canvas: HTMLCanvasElement, opts: { night: boolean; still: boolean; angle?: number }): Field {
  canvas.width = canvas.height = SHOWN;
  const shown = canvas.getContext("2d", { alpha: false })!;
  shown.imageSmoothingQuality = "high";
  const small = document.createElement("canvas");
  small.width = small.height = SIZE;
  const ctx = small.getContext("2d", { alpha: false })!;
  const img = ctx.createImageData(SIZE, SIZE);
  const px = img.data;
  for (let i = 3; i < px.length; i += 4) px[i] = 255;

  let dark = opts.night ? 1 : 0;
  let darkTo = dark;
  let held = opts.still;
  // Blush starts high on the right, as on the first look at the bottle, or wherever the page asks.
  let move = nextMove(opts.angle ?? -0.8 + between(-0.4, 0.4), 0.6);
  let clock = Math.random() * 100;
  const phase = Array.from({ length: 8 }, () => Math.random() * TAU);
  let frame = 0;
  let last = 0;
  let onScreen = true;

  const paint = () => {
    const u = ease(Math.min(1, move.t / move.takes));
    const angle = mix(move.from, move.to, u);
    const reach = mix(move.reachFrom, move.reachTo, u);
    const [bx, by] = [0.5 + Math.cos(angle) * reach, 0.5 + Math.sin(angle) * reach];
    // The turquoise leans off the exact opposite side, so the pair is never a ruler line.
    const lean = angle + Math.PI + Math.sin(clock * 0.11 + phase[0]) * 0.45;
    const [tx, ty] = [0.5 + Math.cos(lean) * 0.62, 0.5 + Math.sin(lean) * 0.62];
    // The two that mix: turquoise wandering inside the blush, blush wandering inside the turquoise.
    const ux = mix(bx, 0.5, 0.42) + Math.sin(clock * 0.16 + phase[1]) * 0.26;
    const uy = mix(by, 0.5, 0.42) + Math.cos(clock * 0.21 + phase[2]) * 0.26;
    const wx = mix(tx, 0.5, 0.42) + Math.cos(clock * 0.18 + phase[3]) * 0.26;
    const wy = mix(ty, 0.5, 0.42) + Math.sin(clock * 0.14 + phase[4]) * 0.26;
    const last = SIZE - 1;
    let i = 0;
    for (let y = 0; y < SIZE; y++) {
      const v = y / last;
      for (let x = 0; x < SIZE; x++) {
        const h = x / last;
        // Stirred twice, the second swirl bent by the first.
        const ax = h + 0.19 * Math.sin(v * 3.3 + clock * 0.23 + phase[5]);
        const ay = v + 0.19 * Math.sin(h * 2.9 - clock * 0.2 + phase[6]);
        const sx = ax + 0.13 * Math.sin(ay * 6.4 - clock * 0.29 + phase[7]);
        const sy = ay + 0.13 * Math.cos(ax * 5.8 + clock * 0.26);
        const b1 = 1 / (0.05 + (sx - bx) * (sx - bx) + (sy - by) * (sy - by));
        const t1 = 1 / (0.05 + (sx - tx) * (sx - tx) + (sy - ty) * (sy - ty));
        const t2 = 0.52 / (0.04 + (sx - ux) * (sx - ux) + (sy - uy) * (sy - uy));
        const b2 = 0.52 / (0.04 + (sx - wx) * (sx - wx) + (sy - wy) * (sy - wy));
        // Opened up towards both ends, or the middle becomes one even lilac.
        const share = Math.min(1, Math.max(0, ((t1 + t2) / (b1 + b2 + t1 + t2) - 0.13) / 0.74));
        const f = share * share * (3 - 2 * share);
        const k = (f * 511) | 0;
        const r = f * 511 - k;
        const a = k * 3;
        const b = k < 511 ? a + 3 : a;
        for (let c = 0; c < 3; c++) {
          const day = DAY_TABLE[a + c] + (DAY_TABLE[b + c] - DAY_TABLE[a + c]) * r;
          px[i + c] = (dark === 0 ? day : mix(day, NIGHT_TABLE[a + c] + (NIGHT_TABLE[b + c] - NIGHT_TABLE[a + c]) * r, dark)) + SCATTER[i + c];
        }
        i += 4;
      }
    }
    ctx.putImageData(img, 0, 0);
    shown.drawImage(small, 0, 0, SHOWN, SHOWN);
  };

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (now - last < FRAME_MS - 2) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const fading = dark !== darkTo;
    if (fading) dark = Math.abs(darkTo - dark) < 0.02 ? darkTo : dark + (darkTo - dark) * Math.min(1, dt * 7);
    if (!held) {
      clock += dt;
      move.t += dt;
      if (move.t > move.takes + move.rests) move = nextMove(move.to, move.reachTo);
    }
    if (!held || fading) paint();
    else sleep();
  };
  const sleep = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  /** Runs only while there is something to see and something to do. */
  const wake = () => {
    if (frame || !onScreen || document.hidden || (held && dark === darkTo)) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  const seen = () => (document.hidden ? sleep() : wake());
  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen) wake();
    else sleep();
  });

  paint();
  io.observe(canvas);
  document.addEventListener("visibilitychange", seen);
  wake();

  return {
    night: (on) => {
      darkTo = on ? 1 : 0;
      wake();
    },
    still: (on) => {
      held = on;
      wake();
    },
    stop: () => {
      sleep();
      io.disconnect();
      document.removeEventListener("visibilitychange", seen);
    },
  };
}
