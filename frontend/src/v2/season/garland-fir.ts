import { CanvasTexture, Color, ExtrudeGeometry, Matrix4, PlaneGeometry, Shape, SRGBColorSpace, Vector3 } from "three";

import { type Needle, seeded } from "./window-lights";

/**
 * What the rail's garland is made of (W5, owner 26 Dec 2026: the first one was hairline needles, flat and cheap).
 * Fir is drawn the way real foliage is: many small flat sprays, each a painted branch cut out by its own edge, dark at
 * the root and light at the tip, so hundreds of them read as one full, deep garland on a phone.
 */

/** One spray of fir, painted once: a twig with three pairs of side twigs, needles all along them. It grows up the picture. */
export function sprayTexture(paint: Needle): CanvasTexture {
  const W = 256;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const next = seeded(1225);
    ctx.translate(W / 2, H - 6);
    ctx.scale(1, -1);
    ctx.lineCap = "round";
    const twig = (x: number, y: number, dir: number, len: number, long: number) => {
      ctx.strokeStyle = paint.stem;
      ctx.lineWidth = long > 40 ? 6 : 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.sin(dir) * len, y + Math.cos(dir) * len);
      ctx.stroke();
      const steps = Math.ceil(len / 7);
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const px = x + Math.sin(dir) * len * t;
        const py = y + Math.cos(dir) * len * t;
        for (const side of [-1, 1]) {
          const a = dir + side * (0.55 + next() * 0.35) * (1 - t * 0.35);
          const l = long * (1 - 0.6 * t * t) * (0.75 + next() * 0.5);
          const tx = px + Math.sin(a) * l;
          const ty = py + Math.cos(a) * l;
          const shade = ctx.createLinearGradient(px, py, tx, ty);
          shade.addColorStop(0, paint.root);
          shade.addColorStop(0.55, paint.mid);
          shade.addColorStop(0.92, paint.tip);
          shade.addColorStop(1, paint.frost);
          ctx.strokeStyle = shade;
          ctx.lineWidth = 4.5 - 2 * t;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }
      }
    };
    // The side twigs first, so the middle one lies over where they leave it.
    for (const [t, len] of [[0.16, 132], [0.36, 114], [0.56, 88]] as const) for (const side of [-1, 1]) twig(0, 480 * t, side * (0.66 + next() * 0.12), len, 34);
    twig(0, 0, 0, 480, 46);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The card a spray is painted on: one wide and one long, standing on its root, folded a little along its twig and bowed, so light falls differently on each half. */
export function sprayGeometry(): PlaneGeometry {
  const card = new PlaneGeometry(1, 1, 2, 3).translate(0, 0.5, 0);
  const at = card.attributes.position;
  for (let i = 0; i < at.count; i++) at.setZ(i, 0.24 * Math.abs(at.getX(i)) - 0.22 * at.getY(i) ** 2);
  card.computeVertexNormals();
  return card;
}

/** One spray on the rod: where it stands and how it leans, its own tint, where its middle is (for the lamps' light), and which way is out from the rod at its root. */
export type Spray = { matrix: Matrix4; colour: Color; mid: Vector3; out: [number, number] };

/**
 * The sprays of a garland `length` rod radii long with the rod through its middle: a full cover, all round the rod and
 * all along it, with no way through to the metal (owner, 26 Dec 2026: no spiral, one mesh of fir). They lean both ways
 * along the rod, more and more of them outwards towards its ends: a spray that points at whoever looks at the rail
 * from its middle hides nothing, and the bare sleeve would show there. Short dark ones fill the inside, long light ones
 * make the outside.
 */
export function sprays(length: number, many: number, tints: readonly string[], next: () => number): Spray[] {
  const radial = new Vector3();
  const round = new Vector3();
  const dir = new Vector3();
  const side = new Vector3();
  const face = new Vector3();
  return Array.from({ length: many }, (_, i) => {
    // Spread evenly along and round the rod first, then shaken, so no bare patch is left by chance.
    const x = ((i + next()) / many - 0.5) * length;
    const angle = i * 2.39996 + (next() - 0.5) * 1.2;
    const outer = i % 3 > 0;
    const len = outer ? 2.5 + next() * 1.3 : 1.7 + next() * 0.8;
    const lean = outer ? 0.55 + next() * 0.55 : 0.9 + next() * 0.5;
    radial.set(0, Math.sin(angle), Math.cos(angle));
    round.set(0, Math.cos(angle), -Math.sin(angle));
    const way = next() < 0.5 + (x / length) * 1.4 ? 1 : -1;
    dir.set(way * Math.cos(lean), 0, 0).addScaledVector(radial, Math.sin(lean)).addScaledVector(round, (next() - 0.35) * 0.5).normalize();
    side.crossVectors(dir, radial).normalize();
    face.crossVectors(side, dir);
    const roll = (next() - 0.5) * 2.2;
    side.applyAxisAngle(dir, roll);
    face.applyAxisAngle(dir, roll);
    const root = 1 + 0.45 * next();
    const wide = len * (0.52 + next() * 0.16);
    const matrix = new Matrix4().makeBasis(side.clone().multiplyScalar(wide), dir.clone().multiplyScalar(len), face.clone()).setPosition(x, radial.y * root, radial.z * root);
    const colour = new Color(tints[Math.floor(next() * tints.length)]).multiplyScalar(outer ? 0.74 + next() * 0.36 : 0.4 + next() * 0.2);
    return { matrix, colour, mid: new Vector3(x, radial.y * root, radial.z * root).addScaledVector(dir, len * 0.6), out: [radial.y, radial.z] };
  });
}

/** One ornament set in the fir: a glass ball in the first or second colour, or the star; where it sits, its size and how it is turned. */
export type Ornament = { kind: "ball" | "star"; tone: number; at: Vector3; size: number; turn: number };

/**
 * The ornaments of a garland `length` rod radii long: set into the front of the fir, never hung under it, so they stay
 * clear of the hooks and the price tags however the pieces slide. A large ball about every `gap`, a small one or the
 * star between some of them.
 */
export function ornaments(length: number, gap: number, next: () => number): Ornament[] {
  const out: Ornament[] = [];
  const many = Math.max(1, Math.round(length / gap));
  for (let i = 0; i < many; i++) {
    const x = ((i + 0.3 + next() * 0.4) / many - 0.5) * length;
    const set = (dx: number, kind: Ornament["kind"], tone: number, size: number) => {
      // Round the front of the garland, from a little under its middle to near its top.
      const up = -0.5 + next() * 1.5;
      out.push({ kind, tone, at: new Vector3(x + dx, Math.sin(up) * 2.5, Math.cos(up) * 2.5), size, turn: (next() - 0.5) * 0.9 });
    };
    set(0, "ball", 0, 1.1 + next() * 0.25);
    const beside = next();
    if (beside < 0.4) set(gap * (0.3 + next() * 0.2), "ball", 1, 0.75 + next() * 0.2);
    else if (beside < 0.7) set(gap * (0.3 + next() * 0.2), "star", 0, 1.05);
  }
  return out;
}

/** A five pointed star, one across from point to point, thick enough to catch the light as it turns. */
export function starGeometry(): ExtrudeGeometry {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.44 : 1;
    const a = (i / 10) * Math.PI * 2;
    if (i === 0) shape.moveTo(0, r);
    else shape.lineTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -0.08);
}
