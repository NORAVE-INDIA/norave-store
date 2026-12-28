"use client";

import { useFrame } from "@react-three/fiber";
import { useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CanvasTexture, Color, CustomBlending, CylinderGeometry, DstAlphaFactor, type Group, type InstancedMesh, type Material, type Mesh, Object3D, OneFactor, QuadraticBezierCurve3, TubeGeometry, Vector3, ZeroFactor } from "three";

import type { SeasonLook } from "@/lib/season";
import { useGlow } from "@/lib/season-look";
import { useResolvedTheme } from "@/lib/theme/theme-store";

import { ornaments, sprayGeometry, sprays, sprayTexture, starGeometry } from "./garland-fir";
import { leanAt, newGarland, stepGarland } from "./garland-physics";
import { GARLAND, HER_GARLAND, LIGHTS, seeded } from "./window-lights";

/** A soft round glow, drawn once: light on black, since it is only ever added to what is behind it. */
function haloTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgb(255,255,255)");
    g.addColorStop(0.25, "rgb(115,115,115)");
    g.addColorStop(1, "rgb(0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}

// Everything below is measured in rod radii.
/** The garland is made in whole stretches of this length, so a window being resized makes it again only now and then. */
const STRETCH = 8;
/** For every radius of rod: how many sprays of fir and how many lamps; and the most sprays a very wide rail may carry. */
const SPRAYS = 20.6;
const LAMPS = 0.69;
const MOST = 9000;
/** How far the string of lamps goes round the rod for every radius along it. */
const WOUND = 1.18;
/** About how far apart the large ornaments sit. */
const ORNAMENT_GAP = 10;
/** The fir is felt in parts this long, and a hook is felt this far to either side of it. */
const PART = 1.5;
const REACH = 3.5;

/**
 * Everything that is made once, for a garland `length` long: the sleeve that hides the rod, the fir standing all over
 * it, where each lamp sits in it with its own colour and beat and the light it throws on the fir beside it, and the
 * ornaments set in its front.
 */
function build(look: SeasonLook, dark: boolean, length: number, hers: boolean, bend: number) {
  const next = seeded(look === "christmas" ? 2412 : 3112);
  const paint = (hers ? HER_GARLAND : GARLAND)[look];
  // The window's own lights: warm white, and for the New Year a few cool ones among them.
  const street = LIGHTS[look].street;
  const glows = (look === "new_year" ? [...street, ...street, ...LIGHTS[look].spark] : [...street]).map((hex) => new Color(hex));
  const count = Math.round(length * LAMPS);
  const lamps = Array.from({ length: count }, (_, i) => {
    const x = ((i + 0.2 + next() * 0.6) / count - 0.5) * length;
    const round = -x * WOUND + (next() - 0.5) * 0.9;
    const r = 2.5 + next() * 0.8;
    return { x, y: Math.sin(round) * r, z: Math.cos(round) * r, r, glow: glows[Math.floor(next() * glows.length)], beat: 0.8 + next() * 1.6, phase: next() * 6.283 };
  });
  const fir = sprays(length, Math.min(MOST, Math.round(length * SPRAYS)), paint.tints, next);
  // By night the fir is dim but for the pools the lamps throw on it; by day it is its own colour, only warmed by them.
  const warm = new Color(paint.warm);
  const base = new Float32Array(fir.length * 16);
  fir.forEach((spray, k) => {
    base.set(spray.matrix.elements, k * 16);
    const beside = Math.floor((spray.mid.x / length + 0.5) * count);
    let near = Infinity;
    for (let i = Math.max(0, beside - 2); i <= Math.min(count - 1, beside + 2); i++) near = Math.min(near, (spray.mid.x - lamps[i].x) ** 2 + (spray.mid.y - lamps[i].y) ** 2 + (spray.mid.z - lamps[i].z) ** 2);
    const lit = 1 / (1 + near / 1.4);
    spray.colour.multiplyScalar(dark ? 0.6 : 1).lerp(warm, lit * (dark ? 0.55 : 0.25)).multiplyScalar(1 + lit * (dark ? 1.2 : 0.35));
  });
  const set = ornaments(length, ORNAMENT_GAP, next);
  // On a rod that arches, everything comes down with it towards the ends.
  if (bend) {
    fir.forEach((spray, k) => (base[k * 16 + 13] -= bend * spray.matrix.elements[12] ** 2));
    lamps.forEach((lamp) => (lamp.y -= bend * lamp.x ** 2));
    set.forEach((one) => (one.at.y -= bend * one.at.x ** 2));
  }
  const drop = bend * (length / 2) ** 2;
  const sleeve = bend
    ? new TubeGeometry(new QuadraticBezierCurve3(new Vector3(-length / 2, -drop, 0), new Vector3(0, drop, 0), new Vector3(length / 2, -drop, 0)), 48, 1.3, 12)
    : new CylinderGeometry(1.3, 1.3, length, 12, 1, true).rotateZ(Math.PI / 2);
  const parts = Array.from({ length: Math.ceil(length / PART) + 1 }, (_, j) => -length / 2 + j * PART);
  const made = { sleeve, halo: haloTexture(), needles: sprayTexture(paint.needle), spray: sprayGeometry(), star: starGeometry() };
  return {
    ...made,
    paint,
    length,
    lamps,
    fir,
    base,
    parts,
    balls: set.filter((one) => one.kind === "ball"),
    stars: set.filter((one) => one.kind === "star"),
    glass: paint.glass.map((hex) => new Color(hex)),
    dispose: () => Object.values(made).forEach((part) => part.dispose()),
  };
}

type Props = {
  /** The look on the rail, or null when its lights are off. */
  look: SeasonLook | null;
  /** Quiet, or a shopper who asked for less movement: the fir stays as it stands and the lamps hold their light. */
  calm: boolean;
  dark: boolean;
  /** The garland's length along the rod and the rod's radius, in the scene's units. */
  length: number;
  radius: number;
  /** Her own fir and glass (WOMENS-STORE-PLAN.md), and how far the rod comes down for the square of the way from its middle, in the scene's units. */
  hers?: boolean;
  arch?: number;
  /** The rail's own pieces: how many, where each hangs along the rod (0 is its middle) and how far it swings now, in radians. */
  pieces: number;
  at: (i: number) => number;
  swing: (i: number) => number;
};

export type GarlandLook = Pick<Props, "look" | "calm" | "dark">;

/** What the garland wears now: the look on the rail, whether it stays calm, and the theme. Read outside the canvas. */
export function useGarlandLook(): GarlandLook {
  const glow = useGlow("rail");
  const reduced = useReducedMotion() ?? false;
  const dark = useResolvedTheme() === "dark";
  return { look: glow?.look ?? null, calm: (glow?.quiet ?? false) || reduced, dark };
}

/**
 * The season's garland on the trending rail (W4, made again in W5, owner 26 Dec 2026): one full mesh of fir all along
 * the rod, warm lamps nestled in it and a few ornaments of glass and brass set in its front; the same fir gilded for
 * the New Year. It stays on the rod, and the hooks move through it the way someone walks through grass: the fir parts
 * round each hook, is swept the way a sliding hook goes, springs back and sways after it has passed, and is stirred
 * by a piece that swings. It grows out of the rod when the look comes and goes back into it when the look ends. Drawn
 * inside the rail's canvas, at the rod's middle.
 */
export function RailGarland(props: Props) {
  const [kept, setKept] = useState(props.look);
  if (props.look && !kept) setKept(props.look);
  if (!kept || props.length <= 0 || props.radius <= 0) return null;
  // A new look never swaps in (W5): the old garland goes back into the rod and the new one grows out of it.
  return <Fir {...props} look={kept} leaving={props.look !== kept} onGone={() => setKept(props.look)} />;
}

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

function Fir({ look, leaving, onGone, calm, dark, length, radius: R, hers = false, arch = 0, pieces, at, swing }: Omit<Props, "look"> & { look: SeasonLook; leaving: boolean; onGone: () => void }) {
  const stretches = Math.max(2, Math.ceil(length / R / STRETCH));
  const made = useMemo(() => build(look, dark, stretches * STRETCH, hers, arch * R), [look, dark, stretches, hers, arch, R]);
  useEffect(() => () => made.dispose(), [made]);
  const { paint } = made;
  const root = useRef<Group>(null);
  const needles = useRef<InstancedMesh>(null);
  const bulbs = useRef<InstancedMesh>(null);
  const halos = useRef<InstancedMesh>(null);
  const balls = useRef<InstancedMesh>(null);
  const stars = useRef<InstancedMesh>(null);
  const sim = useRef(newGarland());
  const live = useRef({ grow: 0, clock: 0, fade: 1, placed: false });

  // What is set once: every spray of fir as it stands, and each glass ball's colour. The frame below places the rest.
  useLayoutEffect(() => {
    const firs = needles.current;
    if (firs) {
      firs.instanceMatrix.array.set(made.base);
      made.fir.forEach((spray, k) => firs.setColorAt(k, spray.colour));
      firs.instanceMatrix.needsUpdate = true;
      if (firs.instanceColor) firs.instanceColor.needsUpdate = true;
    }
    made.balls.forEach((ball, i) => balls.current?.setColorAt(i, made.glass[hers ? i % made.glass.length : ball.tone]));
    if (balls.current?.instanceColor) balls.current.instanceColor.needsUpdate = true;
    live.current.placed = false;
  }, [made, hers]);

  useFrame((_, delta) => {
    const l = live.current;
    const dt = Math.min(delta, 0.05);
    l.clock += dt;
    // Out of the rod as the look arrives, back into it, quicker, as it leaves.
    const to = leaving ? 0 : 1;
    l.grow += (to - l.grow) * Math.min(1, dt * (leaving ? 7 : 3.5));
    if (!leaving && l.grow > 0.995) l.grow = 1;
    if (leaving && l.grow < 0.02) return onGone();
    // Calm, nothing grows: it comes into view where it stands and fades away again. So does one on an arch, which would
    // otherwise begin as a straight line.
    const fades = calm || arch !== 0;
    const thick = fades ? R : R * l.grow;
    root.current?.scale.set(R, thick, thick);
    const fade = fades ? l.grow : 1;
    if (root.current && fade !== l.fade) seeThrough(root.current, (l.fade = fade));

    // The first moments the rail is still finding its places: nothing has moved through the fir yet.
    const g = sim.current;
    stepGarland(g, made.parts, pieces, (i) => at(i) / R, swing, REACH, dt, calm || l.clock < 0.15);
    if (root.current) root.current.rotation.x = g.twist;
    const first = made.parts[0];
    // Nothing is written while the fir stands still, but for the frame that sets it down.
    const moves = !g.still || !l.placed;
    l.placed = g.still;

    // The fir leans along the rod, its tips furthest: each spray is sheared by how far it stands out from the rod.
    const firs = needles.current;
    if (firs && moves) {
      const m = firs.instanceMatrix.array;
      const b = made.base;
      for (let k = 0; k < made.fir.length; k++) {
        const i = k * 16;
        const lean = leanAt(g, b[i + 12], first, PART);
        const [ry, rz] = made.fir[k].out;
        m[i] = b[i] + lean * (ry * b[i + 1] + rz * b[i + 2]);
        m[i + 4] = b[i + 4] + lean * (ry * b[i + 5] + rz * b[i + 6]);
        m[i + 8] = b[i + 8] + lean * (ry * b[i + 9] + rz * b[i + 10]);
      }
      firs.instanceMatrix.needsUpdate = true;
    }

    // The lamps ride in the fir, each with its own colour and beat.
    const bulb = bulbs.current;
    const halo = halos.current;
    if (bulb && halo) {
      o.rotation.set(0, 0, 0);
      made.lamps.forEach((lamp, j) => {
        const bright = calm ? 0.9 : 0.76 + 0.24 * Math.sin(l.clock * lamp.beat + lamp.phase);
        bulb.setColorAt(j, c.copy(lamp.glow).multiplyScalar(0.9 + bright * 0.5));
        halo.setColorAt(j, c.copy(lamp.glow).multiplyScalar(bright * (dark ? 0.5 : 0.3)));
        if (!moves) return;
        o.position.set(lamp.x + leanAt(g, lamp.x, first, PART) * lamp.r * 0.8, lamp.y, lamp.z);
        o.scale.setScalar(0.34);
        o.updateMatrix();
        bulb.setMatrixAt(j, o.matrix);
        o.position.z += 0.3;
        // By day the glow is small and faint: the fir has daylight on it already.
        o.scale.setScalar(dark ? 4.4 : 2);
        o.updateMatrix();
        halo.setMatrixAt(j, o.matrix);
      });
      for (const mesh of [bulb, halo]) {
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        if (moves) mesh.instanceMatrix.needsUpdate = true;
      }
    }

    // The ornaments are set in the fir and go where it goes; a star rocks a little as it does.
    const round = balls.current;
    const pointed = stars.current;
    if (!moves || !round || !pointed) return;
    made.balls.forEach((ball, i) => {
      o.position.set(ball.at.x + leanAt(g, ball.at.x, first, PART) * 2, ball.at.y, ball.at.z);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(ball.size);
      o.updateMatrix();
      round.setMatrixAt(i, o.matrix);
    });
    made.stars.forEach((star, i) => {
      const lean = leanAt(g, star.at.x, first, PART);
      o.position.set(star.at.x + lean * 2, star.at.y, star.at.z);
      // Turned to face out of the fir, a little towards whoever looks at the rail.
      o.rotation.set(-Math.atan2(star.at.y, star.at.z) * 0.6, star.turn, -lean * 0.5);
      o.scale.setScalar(star.size);
      o.updateMatrix();
      pointed.setMatrixAt(i, o.matrix);
    });
    round.instanceMatrix.needsUpdate = true;
    pointed.instanceMatrix.needsUpdate = true;
  });

  const lamps = made.lamps.length;
  const firs = made.fir.length;
  return (
    <group ref={root} scale={[R, 0, 0]}>
      <mesh geometry={made.sleeve}>
        <meshStandardMaterial color={paint.sleeve} roughness={0.9} metalness={0} />
      </mesh>
      <instancedMesh key={`f${firs}`} ref={needles} args={[made.spray, undefined, firs]} frustumCulled={false}>
        {/* Cut out by the painted spray's own edge, and smoothed by the canvas's antialiasing; premultiplied, or a soft edge is brighter than the page and speckles white on paper. */}
        <meshStandardMaterial map={made.needles} alphaTest={0.2} alphaToCoverage premultipliedAlpha roughness={paint.gilt ? 0.42 : 0.72} metalness={paint.gilt} envMapIntensity={1.2} side={2} />
      </instancedMesh>
      <instancedMesh key={`b${lamps}`} ref={bulbs} args={[undefined, undefined, lamps]} frustumCulled={false}>
        <sphereGeometry args={[1, 10, 8]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {/* Light only added to what is behind it, never laid over it. By day it falls on the fir alone (what is already drawn), as it would bleach the paper past it. */}
      <instancedMesh key={`h${lamps}`} ref={halos} args={[undefined, undefined, lamps]} frustumCulled={false} renderOrder={2}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={made.halo} transparent depthWrite={false} toneMapped={false} blending={CustomBlending} blendSrc={dark ? OneFactor : DstAlphaFactor} blendDst={OneFactor} blendSrcAlpha={ZeroFactor} blendDstAlpha={OneFactor} />
      </instancedMesh>
      <instancedMesh key={`o${made.balls.length}`} ref={balls} args={[undefined, undefined, made.balls.length]} frustumCulled={false}>
        <sphereGeometry args={[1, 20, 14]} />
        <meshPhysicalMaterial roughness={0.16} metalness={hers ? 0.3 : 0.85} clearcoat={1} clearcoatRoughness={0.1} envMapIntensity={1.5} />
      </instancedMesh>
      <instancedMesh key={`s${made.stars.length}`} ref={stars} args={[made.star, undefined, made.stars.length]} frustumCulled={false}>
        <meshStandardMaterial color={paint.brass} roughness={0.28} metalness={0.95} envMapIntensity={1.4} />
      </instancedMesh>
    </group>
  );
}
