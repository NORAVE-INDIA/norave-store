"use client";

import { ContactShadows } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import "@/lib/three/quiet-clock";
import { type RefObject, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CanvasTexture, Color, type Group, type Material, type MeshPhysicalMaterial, SRGBColorSpace } from "three";

import { buildHat, disposeHat, HAT_TURN } from "@/lib/three/hat-geometry";
import { makeInk, setInk } from "@/lib/three/ink-line";
import { useResolvedTheme } from "@/lib/theme/theme-store";
import { useThemeTokens } from "@/lib/theme/use-theme-tokens";
import { displayFontFamily, Studio, useLeather } from "@/lib/three/studio";

const TOKENS = ["--ink", "--hat-felt", "--hat-band", "--brand-grey", "--background", "--hat-shadow", "--hat-paper"] as const;

type Props = { still: boolean; className?: string; onReady?: () => void; /** The page's drawing has finished: fill the hat. */ begin?: boolean };

/** The house mark, diamond over the wordmark, drawn for the plate on the band. Transparent around the letters. */
function houseMark(colour: string): CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = colour;
  const family = displayFontFamily();
  ctx.font = "500 86px " + family;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const word = "NORAVÉ";
  const tracking = 36;
  const widths = [...word].map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (word.length - 1);
  let x = w / 2 - total / 2;
  [...word].forEach((c, i) => {
    ctx.fillText(c, x + widths[i] / 2, h * 0.62);
    x += widths[i] + tracking;
  });
  ctx.save();
  ctx.translate(w / 2, h * 0.2);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-9, -9, 18, 18);
  ctx.restore();
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** The opening's timeline, in seconds from `begin`: the leather fills in under the ink, then the ink lifts. */
const DRAW = { fillFrom: 0.1, fill: 1.1, inkFrom: 0.8, ink: 0.8 } as const;

/** The pose the hat holds while it is a drawing; the page's drawing was made from this pose. */
export const POSE = { tilt: -0.2 } as const;
const DRAW_END = DRAW.inkFrom + DRAW.ink;
/** Frames the hat draws before it says it is ready, so the first, slow frames happen out of sight. */
const WARM_FRAMES = 4;

/** Sets how much of the floor shadow shows (0 to 1 of its own strength). */
function fadeShadow(group: Group | null, amount: number) {
  group?.traverse((o) => {
    const mat = (o as { material?: Material & { opacity: number; userData: { full?: number } } }).material;
    if (!mat || !("opacity" in mat)) return;
    mat.userData.full ??= mat.opacity;
    mat.opacity = (mat.userData.full ?? 1) * amount;
  });
}

/** The leaning brim dips below the floor its shadow lies on, so the shadow is pushed behind the hat and never falls across the felt. */
function behindHat(group: Group | null) {
  group?.traverse((o) => {
    const mat = (o as { material?: Material }).material;
    if (mat) Object.assign(mat, { polygonOffset: true, polygonOffsetUnits: 1e6 });
  });
}

/** Paints a leather part on its way from the bare page (0) to finished leather (1): its colour, its glow of page
 * colour and its shine all move together, and the surface stays solid, so the hat never looks see through. */
function paintLeather(mat: MeshPhysicalMaterial | null, from: Color, to: Color, f: number) {
  if (!mat) return;
  const base = (mat.userData.base ??= { env: mat.envMapIntensity, coat: mat.clearcoat }) as { env: number; coat: number };
  mat.color.copy(from).lerp(to, f);
  mat.emissive.copy(from);
  mat.emissiveIntensity = 1 - f;
  mat.envMapIntensity = base.env * f;
  mat.clearcoat = base.coat * f;
}

/** The hat itself: rises in once, turns slowly, leans with the pointer and tips as the page scrolls. */
function Hat({ felt, band, grey, mark, ink, paper, dark, still, begin, shadow, onReady }: { felt: string; band: string; grey: string; mark: string; ink: string; paper: string; dark: boolean; still: boolean; begin: boolean; shadow: RefObject<Group | null>; onReady?: () => void }) {
  // Tells the hero the hat has painted its first frame, once, so the drawing can hand over to it.
  // Tells the hero the hat is ready only after it has drawn a few frames, so preparing its shaders and textures
  // happens before the hand over and never as a stall in the middle of it.
  const frames = useRef(0);
  useFrame(() => {
    frames.current += 1;
    if (frames.current === WARM_FRAMES) requestAnimationFrame(() => onReady?.());
  });
  const tilt = useRef<Group>(null);
  const spin = useRef<Group>(null);
  const geo = useMemo(() => buildHat(), []);
  const logo = useMemo(() => houseMark(mark), [mark]);
  const skin = useLeather(5, 1.3);
  const brimSkin = useLeather(11, 0.8);
  const bandSkin = useLeather(10, 0.5);
  // Black leather in daylight is polished; pale leather at night is matte.
  const gloss = dark ? 0.86 : 0.5;
  useEffect(() => () => disposeHat(geo), [geo]);
  useEffect(() => () => logo.dispose(), [logo]);

  // The opening: the hat stands as an ink line drawing of itself (the page shows the same drawing before the 3D is
  // ready, so the hand over cannot be seen). Once `begin` is true the leather fills in under the ink, the ink
  // lifts and only then does the hat start to turn and follow the pointer.
  const inkMats = useMemo(() => [makeInk(ink), makeInk(ink), makeInk(ink), makeInk(ink)], [ink]);
  useEffect(() => () => inkMats.forEach((m) => m.dispose()), [inkMats]);
  const leathers = useRef<(MeshPhysicalMaterial | null)[]>([]);
  const metals = useRef<(Material | null)[]>([]);
  const drawn = useRef(still);
  const begunAt = useRef<number | null>(null);
  const paperColour = useMemo(() => new Color(paper), [paper]);
  const targets = useMemo(() => [new Color(felt), new Color(felt), new Color(band), new Color(band)], [felt, band]);
  // The ink exists only while the opening runs, so a theme change later never brings it back.
  const [inkOn, setInkOn] = useState(!still);

  const pointer = useRef({ x: 0, y: 0 });
  useEffect(() => {
    if (still) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [still]);

  const camera = useThree((s) => s.camera);
  useEffect(() => camera.lookAt(0, -0.05, 0), [camera]);

  const drawStep = (since: number) => {
    const f = easeOut(clamp01((since - DRAW.fillFrom) / DRAW.fill));
    leathers.current.forEach((mat, i) => paintLeather(mat, paperColour, targets[i], f));
    metals.current.forEach((mat) => {
      if (mat) mat.opacity = f;
    });
    fadeShadow(shadow.current, f);
    const inkLeft = 1 - smooth(clamp01((since - DRAW.inkFrom) / DRAW.ink));
    inkMats.forEach((mat) => setInk(mat, 9, inkLeft));
    if (since >= DRAW_END) {
      drawn.current = true;
      leathers.current.forEach((mat, i) => paintLeather(mat, paperColour, targets[i], 1));
      setInkOn(false);
    }
  };

  const clock = useRef(0);
  useFrame((_, dt) => {
    const t = tilt.current;
    const s = spin.current;
    if (!t || !s) return;
    const step = Math.min(dt, 0.05);
    clock.current += step;
    if (still) {
      t.scale.setScalar(1);
      t.position.y = 0;
      t.rotation.set(-0.22, 0, 0);
      s.rotation.y = 0.6;
      return;
    }
    if (!begin) {
      // Holding the drawing's pose until the page hands over; the shadow comes with the leather.
      inkMats.forEach((mat) => setInk(mat, 9, 1));
      leathers.current.forEach((mat, i) => paintLeather(mat, paperColour, targets[i], 0));
      fadeShadow(shadow.current, 0);
      return;
    }
    begunAt.current ??= clock.current;
    const since = clock.current - begunAt.current;
    if (!drawn.current) drawStep(since);
    const live = smooth(clamp01((since - DRAW_END) / 0.9));
    const scroll = typeof window === "undefined" ? 0 : Math.min(1, window.scrollY / Math.max(1, window.innerHeight * 0.9));
    s.rotation.y += step * HAT_TURN * live;
    const targetX = POSE.tilt + (pointer.current.y * 0.14 - scroll * 0.4) * live;
    const targetZ = pointer.current.x * 0.1 * live;
    t.rotation.x = lerp(t.rotation.x, targetX, 0.04);
    t.rotation.z = lerp(t.rotation.z, targetZ, 0.04);
    t.position.y = (Math.sin(since * 0.7) * 0.025 + scroll * 0.3) * live;
  });

  return (
    <group ref={tilt} position={[0, 0, 0]} rotation={[POSE.tilt, 0, 0]} scale={1}>
      <group ref={spin} position={[0, -0.34, 0]}>
        <mesh geometry={geo.crown}>
          <meshPhysicalMaterial ref={(m) => { leathers.current[0] = m; }} color={felt} {...skin} normalScale={[1.6, 1.6]} roughness={gloss} metalness={0} clearcoat={dark ? 0 : 0.35} clearcoatRoughness={0.5} envMapIntensity={dark ? 0.8 : 1.1} />
        </mesh>
        <mesh geometry={geo.brim}>
          <meshPhysicalMaterial ref={(m) => { leathers.current[1] = m; }} color={felt} {...brimSkin} normalScale={[1.6, 1.6]} roughness={gloss} metalness={0} clearcoat={dark ? 0 : 0.35} clearcoatRoughness={0.5} envMapIntensity={dark ? 0.8 : 1.1} />
        </mesh>
        <mesh geometry={geo.binding}>
          <meshPhysicalMaterial ref={(m) => { leathers.current[2] = m; }} color={band} {...bandSkin} roughness={0.55} metalness={0} envMapIntensity={0.8} />
        </mesh>
        <mesh geometry={geo.band}>
          <meshPhysicalMaterial ref={(m) => { leathers.current[3] = m; }} color={band} {...bandSkin} normalScale={[0.7, 0.7]} roughness={0.5} metalness={0.05} clearcoat={0.5} clearcoatRoughness={0.35} envMapIntensity={1} />
        </mesh>
        {inkOn ? (
          <>
            <mesh geometry={geo.crown} material={inkMats[0]} renderOrder={2} />
            <mesh geometry={geo.brim} material={inkMats[1]} renderOrder={2} />
            <mesh geometry={geo.binding} material={inkMats[2]} renderOrder={2} />
            <mesh geometry={geo.band} material={inkMats[3]} renderOrder={2} />
          </>
        ) : null}
        <mesh geometry={geo.plate}>
          <meshPhysicalMaterial ref={(m) => { metals.current[0] = m; }} opacity={still ? 1 : 0} map={logo} transparent alphaTest={0.2} roughness={0.35} metalness={0.9} color={grey} envMapIntensity={1.2} />
        </mesh>
        <mesh geometry={geo.buckle}>
          <meshStandardMaterial ref={(m) => { metals.current[1] = m; }} transparent opacity={still ? 1 : 0} color={grey} roughness={0.3} metalness={0.9} envMapIntensity={1.2} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * The NORAVE hat, sculpted in 3D and lit like a studio still life. Colours are
 * the theme's ink on the page background, so it reads as black felt in the
 * light theme and pale felt in the dark one. Renders only while on screen and
 * holds still for people who ask for less motion.
 */
export function HatScene({ still, className, onReady, begin = true }: Props) {
  const tokens = useThemeTokens(TOKENS);
  const ink = tokens["--ink"] || "#000000";
  const felt = tokens["--hat-felt"] || "#5a3b22";
  const band = tokens["--hat-band"] || "#2b1a10";
  const grey = tokens["--brand-grey"] || "#7a7a7a";
  const paper = tokens["--hat-paper"] || tokens["--background"] || "#ffffff";
  const dark = useResolvedTheme() === "dark"; // never by the ink's text: the built styles shorten #ffffff to #fff

  const wrap = useRef<HTMLDivElement>(null);
  const shadow = useRef<Group>(null);
  const layShadow = useCallback((group: Group | null) => {
    shadow.current = group;
    behindHat(group);
  }, []);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: "80px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrap} className={className} aria-hidden>
      <Canvas
        dpr={[1, 2]}
        frameloop={inView ? "always" : "never"}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        camera={{ position: [0, 2.1, 4.6], fov: 30, near: 0.1, far: 20 }}
        style={{ background: "transparent" }}
      >
        <directionalLight position={[2.5, 4.5, 2]} intensity={dark ? 1.2 : 1.8} />
        <directionalLight position={[-2.5, 3, -3]} intensity={dark ? 1.2 : 2.2} />
        <Studio />
        <Suspense fallback={null}>
          <Hat felt={felt} band={band} grey={grey} mark={grey} ink={ink} paper={paper} dark={dark} still={still} begin={begin} shadow={shadow} onReady={onReady} />
        </Suspense>
        <ContactShadows ref={layShadow} position={[0, -0.36, 0]} opacity={dark ? 0.5 : 0.32} scale={3.6} blur={2.6} far={1.6} resolution={512} color={tokens["--hat-shadow"] || ink} frames={160} />
      </Canvas>
    </div>
  );
}
