import { BoxGeometry, type BufferGeometry, CylinderGeometry, LatheGeometry, SplineCurve, Vector2 } from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * A western felt hat built from scratch in 3D: a tall crown with a cattleman
 * crease (one dent down the middle, the front pinched in), a wide brim that
 * curls up at the sides and dips at the front, a satin band and a small buckle.
 * The brim is one unit wide, the crown sits at the origin. Rebuilt once per scene.
 */
export type HatGeometry = { crown: BufferGeometry; brim: BufferGeometry; binding: BufferGeometry; band: BufferGeometry; buckle: BufferGeometry; plate: BufferGeometry };

/** How fast the house hat turns, in radians a second: all the way round in about 40 seconds, on every page it stands on. */
export const HAT_TURN = 0.16;

/** Hats are oval: a touch longer front to back than side to side. */
const OVAL = 1.1;

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The outer edge of the brim's ribbon: a half round, from the underside over to the top. */
const EDGE = Array.from({ length: 13 }, (_, i): [number, number] => {
  const a = (i / 12 - 0.5) * Math.PI;
  return [1.15 + 0.026 * Math.cos(a), -0.008 + 0.02 * Math.sin(a)];
});

/** Runs f over every vertex of a geometry, in place, then rebuilds the normals. */
function sculpt(geometry: BufferGeometry, f: (v: { x: number; y: number; z: number }) => void): BufferGeometry {
  const welded = mergeVertices(geometry, 1e-4);
  const pos = welded.attributes.position;
  const v = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < pos.count; i++) {
    v.x = pos.getX(i);
    v.y = pos.getY(i);
    v.z = pos.getZ(i);
    f(v);
    pos.setXYZ(i, v.x, v.y, v.z * OVAL);
  }
  pos.needsUpdate = true;
  welded.computeVertexNormals();
  // The surface closes on itself down the middle of the front, where each of its two ends knows only its own side. The
  // hat is the same left and right, so light there comes from neither, or the join shows as a line.
  const normal = welded.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getX(i)) > 1e-6) continue;
    const length = Math.hypot(normal.getY(i), normal.getZ(i)) || 1;
    normal.setXYZ(i, 0, normal.getY(i) / length, normal.getZ(i) / length);
  }
  geometry.dispose();
  return welded;
}

/**
 * A surface of revolution from a profile. "smooth" runs a spline through the
 * control points (for the curved crown); otherwise the straight runs are kept
 * and simply cut finer (for the flat brim). Either way the profile is dense,
 * so curves and the sculpting below never show as steps. A profile runs from the underside out and up to the top:
 * the other way round builds the shape inside out, and its edge splits into lines.
 */
function lathe(points: [number, number][], smooth: boolean, segments = 288) {
  const control = points.map(([r, y]) => new Vector2(r, y));
  let profile: Vector2[];
  if (smooth) {
    profile = new SplineCurve(control).getPoints(160);
  } else {
    profile = [];
    for (let i = 0; i < control.length - 1; i++) {
      const a = control[i];
      const b = control[i + 1];
      const steps = Math.max(1, Math.round(a.distanceTo(b) / 0.012));
      for (let k = 0; k < steps; k++) profile.push(a.clone().lerp(b, k / steps));
    }
    profile.push(control[control.length - 1].clone());
  }
  // The lathe needs r >= 0; the spline can dip a hair below at the very top.
  for (const v of profile) v.x = Math.max(0, v.x);
  return new LatheGeometry(profile, segments);
}

export function buildHat(): HatGeometry {
  const crown = sculpt(
    lathe(
      // It starts a little inside the brim, or a line of the page shows between the two.
      [[0.64, -0.012], [0.63, 0.18], [0.61, 0.38], [0.59, 0.56], [0.57, 0.7], [0.545, 0.8], [0.5, 0.88], [0.42, 0.94], [0.3, 0.975], [0.16, 0.99], [0, 0.995]],
      true,
    ),
    (v) => {
      const w = smoothstep(0.55, 0.95, v.y);
      // The crease: a deep dent along the middle from front to back, deepest at the top.
      v.y -= 0.3 * Math.exp(-((v.x / 0.24) ** 2)) * w;
      // The front pinch: the sides come in towards the front of the crown, like fingers pressed it.
      const front = Math.exp(-(((v.z - 0.4) / 0.3) ** 2)) * smoothstep(0.45, 0.95, v.y);
      v.x *= 1 - 0.3 * front;
      v.y -= 0.06 * front;
    },
  );

  // The sides of the brim roll up high, the front and back dip a little.
  const curl = (v: { x: number; y: number; z: number }) => {
    const r = Math.hypot(v.x, v.z) || 1;
    const t = Math.min(1, Math.max(0, (r - 0.62) / 0.53));
    const side = (v.x * v.x) / (r * r);
    const frontness = (v.z * v.z) / (r * r);
    v.y += 0.4 * t ** 2.2 * (0.12 + 0.88 * side * side);
    v.y -= 0.045 * t * frontness * (v.z > 0 ? 1 : 0.7);
  };

  const brim = sculpt(
    lathe([[0.62, -0.016], [1.15, -0.016], [1.164, -0.008], [1.15, 0], [0.62, 0]], false),
    curl,
  );

  // A ribbon bound around the edge of the brim, both its edges sewn down onto the felt, so nothing shows between them.
  const binding = sculpt(
    lathe([[1.118, -0.012], [1.118, -0.028], ...EDGE, [1.118, 0.012], [1.118, -0.004]], false),
    curl,
  );

  const band = sculpt(lathe([[0.644, 0.03], [0.664, 0.04], [0.668, 0.15], [0.65, 0.165]], false), () => {});

  const buckle = new BoxGeometry(0.014, 0.11, 0.08);
  buckle.translate(-0.675, 0.098, 0);

  // A small plate on the front of the band that carries the house mark.
  const plate = new CylinderGeometry(0.676, 0.676, 0.1, 64, 1, true, -0.36, 0.72);
  plate.translate(0, 0.097, 0);
  plate.scale(1, 1, OVAL);

  return { crown, brim, binding, band, buckle, plate };
}

export function disposeHat(h: HatGeometry) {
  h.crown.dispose();
  h.brim.dispose();
  h.binding.dispose();
  h.band.dispose();
  h.buckle.dispose();
  h.plate.dispose();
}
