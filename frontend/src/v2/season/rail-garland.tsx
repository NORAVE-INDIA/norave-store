"use client";

import { useFrame } from "@react-three/fiber";
import { useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AdditiveBlending, CanvasTexture, Color, ConeGeometry, Curve, type Group, type InstancedMesh, type Material, type Mesh, NormalBlending, Object3D, TubeGeometry, Vector3 } from "three";

import type { SeasonLook } from "@/lib/season";
import { useGlow } from "@/lib/season-look";
import { useResolvedTheme } from "@/lib/theme/theme-store";

import { newGarland, stepGarland } from "./garland-physics";
import { GARLAND, LEAF, LIGHTS, seeded } from "./window-lights";

/** The wire's path: round and round the rod, from one end of it to the other. */
class Helix extends Curve<Vector3> {
  constructor(private readonly len: number, private readonly r: number, private readonly turns: number) {
    super();
  }
  getPoint(t: number, target = new Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set((t - 0.5) * this.len, Math.sin(a) * this.r, Math.cos(a) * this.r);
  }
}

/** A soft round glow, drawn once. */
function haloTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}

type Needle = { at: Vector3; dir: Vector3; len: number; colour: Color };

/** The room between two lights, in rod radii. */
const GAP = 5.2;

/**
 * Everything that does not move: the wire, where each light hangs and its colour and beat, and the fir's needles. All of
 * it is measured in rod radii, so a window being resized only scales it and it is made again only when a light is added
 * or taken away.
 */
function build(look: SeasonLook, dark: boolean, length: number) {
  const next = seeded(look === "christmas" ? 2412 : 3112);
  const turns = Math.max(1, Math.round(length / 9));
  const helix = new Helix(length, 1.22, turns);
  const wire = new TubeGeometry(helix, turns * 14, 0.11, 5, false);
  const count = Math.max(2, Math.round(length / GAP));
  const xs = Array.from({ length: count }, (_, j) => (j + 0.5 - count / 2) * GAP);
  // By night the window's own lights, a few of them its sparks; by day its gold leaf, since light cannot glow on paper.
  const night = [...LIGHTS[look].street, ...LIGHTS[look].street, ...LIGHTS[look].spark];
  const palette = dark ? night : LEAF[look];
  const colours = xs.map(() => new Color(palette[Math.floor(next() * palette.length)]));
  const beats = xs.map(() => ({ speed: 0.8 + next() * 1.6, phase: next() * Math.PI * 2 }));
  const fir = GARLAND[look].fir;
  const needles: Needle[] = [];
  const many = fir.length > 0 ? Math.min(3600, Math.floor(length / 0.09)) : 0;
  const p = new Vector3();
  for (let i = 0; i < many; i++) {
    const t = (i + next()) / many;
    helix.getPoint(t, p);
    const round = t * turns * Math.PI * 2 + (next() - 0.5) * 4.4;
    const lean = (next() - 0.5) * 2.4;
    const dir = new Vector3(Math.sin(lean), Math.sin(round) * Math.cos(lean), Math.cos(round) * Math.cos(lean));
    needles.push({ at: new Vector3(p.x, Math.sin(round) * 1.05, Math.cos(round) * 1.05), dir, len: 1 + next() * 1.4, colour: new Color(fir[Math.floor(next() * fir.length)]) });
  }
  const halo = haloTexture();
  // One needle: a thin open cone standing on its base, so it can be stood out from the wire.
  const needle = new ConeGeometry(1, 1, 4, 1, true).translate(0, 0.5, 0);
  return { wire, xs, colours, beats, needles, halo, needle, dispose: () => (wire.dispose(), halo.dispose(), needle.dispose()) };
}

type Props = {
  /** The look on the rail, or null when its lights are off. */
  look: SeasonLook | null;
  /** Quiet, or a shopper who asked for less movement: the lights stay, nothing swings or twinkles. */
  calm: boolean;
  dark: boolean;
  /** The garland's length along the rod and the rod's radius, in the scene's units. */
  length: number;
  radius: number;
  /** The rail's own pieces: how many, where each hangs along the rod (0 is its middle) and how far it swings now, in radians. */
  pieces: number;
  at: (i: number) => number;
  swing: (i: number) => number;
};

/**
 * The season's garland on the trending rail (W4, owner 26 Dec 2026): a wire of small lights wound round the rod, with
 * fir at Christmas. It lives by the rail's own physics: a piece that swings on its hook sets the lights near it
 * swinging, the swing runs along the wire, and the fir rolls a little round the rod. It grows out of the rod when the
 * look comes and goes back into it when the look ends. Drawn inside the rail's canvas, at the rod's middle.
 */
export type GarlandLook = Pick<Props, "look" | "calm" | "dark">;

/** What the garland wears now: the look on the rail, whether it hangs calm, and the theme. Read outside the canvas. */
export function useGarlandLook(): GarlandLook {
  const glow = useGlow("rail");
  const reduced = useReducedMotion() ?? false;
  const dark = useResolvedTheme() === "dark";
  return { look: glow?.look ?? null, calm: (glow?.quiet ?? false) || reduced, dark };
}

export function RailGarland(props: Props) {
  const [kept, setKept] = useState(props.look);
  if (props.look && !kept) setKept(props.look);
  if (!kept || props.length <= 0 || props.radius <= 0) return null;
  // A new look never swaps in (W5): the old garland goes back into the rod and the new one grows out of it.
  return <Wound {...props} look={kept} leaving={props.look !== kept} onGone={() => setKept(props.look)} />;
}

const UP = new Vector3(0, 1, 0);
// Scratch for the frame loop: one garland is painted at a time, so these are shared.
const o = new Object3D();
const c = new Color();

/** How much of the garland shows, 0 to 1, by fading everything it is made of. */
function seeThrough(root: Group, shows: number) {
  root.traverse((part) => {
    const made = (part as Mesh).material as Material | undefined;
    if (!made) return;
    const full = (made.userData.full ??= { opacity: made.opacity, transparent: made.transparent }) as { opacity: number; transparent: boolean };
    const clear = shows < 1 || full.transparent;
    if (made.transparent !== clear) {
      made.transparent = clear;
      made.needsUpdate = true;
    }
    made.opacity = full.opacity * shows;
  });
}

function Wound({ look, leaving, onGone, calm, dark, length, radius: R, pieces, at, swing }: Omit<Props, "look"> & { look: SeasonLook; leaving: boolean; onGone: () => void }) {
  const lights = Math.max(2, Math.round(length / R / GAP));
  const made = useMemo(() => build(look, dark, lights * GAP), [look, dark, lights]);
  useEffect(() => () => made.dispose(), [made]);
  const root = useRef<Group>(null);
  const fir = useRef<Group>(null);
  const needles = useRef<InstancedMesh>(null);
  const bulbs = useRef<InstancedMesh>(null);
  const halos = useRef<InstancedMesh>(null);
  const sim = useRef(newGarland());
  const live = useRef({ grow: 0, clock: 0, fade: 1 });

  // The fir is set once: each needle stands out from the wire, leaning its own way.
  useLayoutEffect(() => {
    const mesh = needles.current;
    if (!mesh) return;
    made.needles.forEach((n, i) => {
      o.position.copy(n.at);
      o.quaternion.setFromUnitVectors(UP, n.dir);
      o.scale.set(0.13, n.len, 0.13);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, n.colour);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [made]);

  useFrame((_, delta) => {
    const l = live.current;
    const dt = Math.min(delta, 0.05);
    l.clock += dt;
    // Out of the rod as the look arrives, back into it, quicker, as it leaves.
    const to = leaving ? 0 : 1;
    l.grow += (to - l.grow) * Math.min(1, dt * (leaving ? 7 : 3.5));
    if (!leaving && l.grow > 0.995) l.grow = 1;
    if (leaving && l.grow < 0.02) return onGone();
    // Calm, nothing grows: it comes into view where it hangs and fades away again.
    const thick = calm ? R : R * l.grow;
    root.current?.scale.set(R, thick, thick);
    const fade = calm ? l.grow : 1;
    if (root.current && fade !== l.fade) seeThrough(root.current, (l.fade = fade));
    stepGarland(sim.current, made.xs, pieces, (i) => at(i) / R, swing, 14, dt, l.clock, calm);
    if (fir.current) fir.current.rotation.x = sim.current.twist;
    const b = bulbs.current;
    const h = halos.current;
    if (!b) return;
    const drop = 2.1;
    for (let j = 0; j < made.xs.length; j++) {
      const a = sim.current.a[j] ?? 0;
      o.position.set(made.xs[j] + Math.sin(a) * drop, -0.8 - Math.cos(a) * drop, 1.05);
      o.rotation.set(0, 0, a);
      o.scale.set(0.62, 0.86, 0.62);
      o.updateMatrix();
      b.setMatrixAt(j, o.matrix);
      const beat = made.beats[j];
      const bright = calm ? 0.92 : 0.74 + 0.26 * Math.sin(l.clock * beat.speed + beat.phase);
      b.setColorAt(j, c.copy(made.colours[j]).multiplyScalar(dark ? bright : 0.9 + (bright - 0.74) * 0.4));
      if (h) {
        o.rotation.set(0, 0, 0);
        o.position.setZ(1.35);
        o.scale.setScalar(dark ? 9 : 5);
        o.updateMatrix();
        h.setMatrixAt(j, o.matrix);
        h.setColorAt(j, c.copy(made.colours[j]).multiplyScalar(bright * (dark ? 0.5 : 1)));
      }
    }
    b.instanceMatrix.needsUpdate = true;
    if (b.instanceColor) b.instanceColor.needsUpdate = true;
    if (h) {
      h.instanceMatrix.needsUpdate = true;
      if (h.instanceColor) h.instanceColor.needsUpdate = true;
    }
  });

  const n = made.xs.length;
  return (
    <group ref={root} scale={[R, 0, 0]}>
      <group ref={fir}>
        <mesh geometry={made.wire}>
          <meshStandardMaterial color={GARLAND[look].wire} roughness={0.6} metalness={look === "new_year" ? 0.8 : 0.1} />
        </mesh>
        {made.needles.length > 0 ? (
          <instancedMesh key={made.needles.length} ref={needles} args={[made.needle, undefined, made.needles.length]} frustumCulled={false}>
            <meshStandardMaterial roughness={0.85} metalness={0} side={2} />
          </instancedMesh>
        ) : null}
      </group>
      <instancedMesh key={`b${n}`} ref={bulbs} args={[undefined, undefined, n]} frustumCulled={false}>
        <sphereGeometry args={[1, 12, 10]} />
        {dark ? <meshBasicMaterial toneMapped={false} /> : <meshStandardMaterial roughness={0.22} metalness={0.75} envMapIntensity={1.5} />}
      </instancedMesh>
      <instancedMesh key={`h${n}${dark}`} ref={halos} args={[undefined, undefined, n]} frustumCulled={false} renderOrder={2}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={made.halo} transparent depthWrite={false} toneMapped={false} blending={dark ? AdditiveBlending : NormalBlending} opacity={dark ? 1 : 0.28} />
      </instancedMesh>
    </group>
  );
}
