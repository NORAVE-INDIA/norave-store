import { Color, DoubleSide, InstancedMesh, MeshStandardMaterial, Object3D, PlaneGeometry, type Texture } from "three";

import type { SeasonLook } from "@/lib/season";

import { LEAF, seeded } from "./window-lights";

/**
 * Gold leaf in the window: thin leaves turn as they come down around the hat, some lie where they landed, and the
 * pointer's air carries them. By day the sun lights them all; at night there are fewer, dark until one turns to the
 * lamp. All of it is one draw call, worked out from one clock, so its first moment is always the same picture.
 */
type Air = { /** the room its shine is taken from */ room: Texture; /** the middle of the hat */ x: number; ground: number; night: boolean; phone: boolean; quiet: boolean };

const SPREAD = { phone: [-1.7, 1.7], computer: [-2.1, 3.6] } as const;
/** Above the frame, where a leaf comes in. */
const TOP = 2.6;

export function leafMesh(look: SeasonLook, { room, x, ground, night, phone, quiet }: Air) {
  const next = seeded(27);
  const colours: readonly string[] = LEAF[look];
  const [falling, lying] = (phone ? [90, 10] : [180, 22]).map((n) => n * (night ? 0.6 : 1) * (quiet ? 0.5 : 1)).map(Math.round);

  // One leaf, a little bent, so it shows a bright and a dark side as it turns.
  const shape = new PlaneGeometry(1, 0.8, 8, 6);
  const at = shape.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const [px, py] = [at.getX(i), at.getY(i)];
    at.setXYZ(i, px * (1 - 0.5 * py * py), py * (1 - 2.4 * px * px) + 0.08 * Math.sin(px * 7), 0.2 * Math.cos(px * 3) + 0.22 * px * py);
  }
  shape.computeVertexNormals();
  const paint = new MeshStandardMaterial({ metalness: 0.72, roughness: 0.26, envMap: room, envMapIntensity: night ? 0.42 : 1.35, side: DoubleSide });
  const mesh = new InstancedMesh(shape, paint, falling + lying);
  mesh.frustumCulled = false;

  const [from, to] = SPREAD[phone ? "phone" : "computer"];
  const tint = new Color();
  const leaves = Array.from({ length: falling + lying }, (_, i) => {
    mesh.setColorAt(i, tint.set(colours[Math.floor(next() ** 1.4 * colours.length)]));
    const rests = i >= falling;
    const near = next();
    return {
      rests,
      // Fewer of them over the words' side of the window.
      x: rests ? x + (next() * 2 - 1) * (phone ? 1 : 1.9) : from + next() ** (phone ? 1 : 0.62) * (to - from),
      y: next(),
      z: rests ? (phone ? 0.2 : 0.75) + next() * (phone ? 0.5 : 0.75) : -2.6 + near * 4,
      size: 0.05 + next() ** 2.4 * 0.1,
      speed: 0.1 + next() * 0.12,
      sway: 0.05 + next() * 0.16,
      turn: 0.7 + next() * 1.7,
      phase: next() * 6.283,
    };
  });

  const it = new Object3D();
  const span = TOP - ground;
  /** Where every leaf is after `t` seconds in the air, carried `drift` to the side. */
  const move = (t: number, drift: number) => {
    leaves.forEach((l, i) => {
      if (l.rests) {
        it.position.set(l.x, ground + 0.012, l.z);
        it.rotation.set(-Math.PI / 2 + Math.sin(l.phase) * 0.3, 0, l.phase);
        it.scale.setScalar(l.size);
      } else {
        const down = (l.y + (t * l.speed) / span) % 1;
        const wide = to - from;
        const across = l.x + Math.sin(t * l.turn * 0.55 + l.phase) * l.sway + drift * (0.5 + l.speed * 4);
        const along = (((across - from) % wide) + wide) % wide;
        it.position.set(from + along, TOP - down * span, l.z);
        it.rotation.set(l.phase + t * l.turn, l.phase * 2 + t * l.turn * 0.6, Math.sin(t * l.turn * 0.4 + l.phase));
        // On a computer the words stand on the left, so a leaf coming down there is gone before it reaches them.
        const clear = phone ? 1 : Math.max(0, (it.position.x + 0.7) * 3, (it.position.y - 0.85) * 3);
        // It arrives above the frame, is gone just as it reaches the paper, and shrinks away at either side: never popping.
        it.scale.setScalar(l.size * Math.min(1, (1 - down) * 9, down * 9, along * 4, (wide - along) * 4, clear));
      }
      it.updateMatrix();
      mesh.setMatrixAt(i, it.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  move(0, 0);
  return { mesh, move };
}
