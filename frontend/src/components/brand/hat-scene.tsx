"use client";

import { ContactShadows, Outlines } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { CanvasTexture, Color, type Group, type Material, type Mesh, type MeshPhysicalMaterial, Plane, type ShaderMaterial, SRGBColorSpace, Vector3 } from "three";

import { buildHat, disposeHat } from "@/lib/three/hat-geometry";
import { useThemeTokens } from "@/lib/theme/use-theme-tokens";
import { displayFontFamily, Studio, useLeather } from "@/lib/three/studio";

const TOKENS = ["--ink", "--hat-felt", "--hat-band", "--brand-grey", "--background"] as const;

type Props = { still: boolean; className?: string; onReady?: () => void };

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
  const word = "NORAVE";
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

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** The drawing's timeline, in seconds from the hat's first frame: the ink sweeps on, the leather fills in, the ink lifts. */
const DRAW = { sweep: 1.3, fillFrom: 1.0, fill: 1.1, inkFrom: 1.9, ink: 0.8 } as const;
const DRAW_END = DRAW.inkFrom + DRAW.ink;

/** Moves the edge of the ink sweep; a three.js plane is changed in place every frame. */
function moveSweep(plane: Plane, at: number) {
  plane.constant = at;
}

/** The hat itself: rises in once, turns slowly, leans with the pointer and tips as the page scrolls. */
function Hat({ felt, band, grey, mark, ink, paper, dark, still, onReady }: { felt: string; band: string; grey: string; mark: string; ink: string; paper: string; dark: boolean; still: boolean; onReady?: () => void }) {
  // Tells the hero the hat has painted its first frame, once, so the drawing can hand over to it.
  const told = useRef(false);
  useFrame(() => {
    if (told.current) return;
    told.current = true;
    requestAnimationFrame(() => onReady?.());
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

  // The opening: the hat is first an ink line drawing of itself (its own outline, swept on left to right), then
  // the leather fills in on the same shape and the ink lifts. Nothing to line up, because it is one hat.
  const sweep = useMemo(() => new Plane(new Vector3(-1, 0, 0), still ? 9 : -1.6), [still]);
  const leathers = useRef<(MeshPhysicalMaterial | null)[]>([]);
  const metals = useRef<(Material | null)[]>([]);
  const inks = useRef<ShaderMaterial[] | null>(null);
  const drawn = useRef(still);
  // The ink layer exists only while the drawing runs, so a theme change later never brings it back.
  const [inkOn, setInkOn] = useState(!still);
  const paperColour = useMemo(() => new Color(paper), [paper]);
  const targets = useMemo(() => [new Color(felt), new Color(felt), new Color(band), new Color(band)], [felt, band]);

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

  const drawStep = (time: number) => {
    moveSweep(sweep, lerp(-1.6, 1.6, smooth(clamp01(time / DRAW.sweep))));
    const f = smooth(clamp01((time - DRAW.fillFrom) / DRAW.fill));
    leathers.current.forEach((mat, i) => {
      if (!mat) return;
      const base = (mat.userData.base ??= { env: mat.envMapIntensity, coat: mat.clearcoat }) as { env: number; coat: number };
      mat.color.copy(paperColour).lerp(targets[i], f);
      mat.emissive.copy(paperColour);
      mat.emissiveIntensity = 1 - f;
      mat.envMapIntensity = base.env * f;
      mat.clearcoat = base.coat * f;
    });
    metals.current.forEach((mat) => {
      if (mat) mat.opacity = f;
    });
    if (!inks.current && spin.current) {
      const found: ShaderMaterial[] = [];
      spin.current.traverse((o) => {
        const mat = (o as Mesh).material as ShaderMaterial | undefined;
        if (mat?.uniforms?.thickness) found.push(mat);
      });
      inks.current = found;
    }
    const inkLeft = 1 - smooth(clamp01((time - DRAW.inkFrom) / DRAW.ink));
    inks.current?.forEach((mat) => {
      mat.uniforms.opacity.value = inkLeft;
    });
    if (time >= DRAW_END) {
      drawn.current = true;
      leathers.current.forEach((mat) => {
        if (mat) mat.emissiveIntensity = 0;
      });
      setInkOn(false);
    }
  };

  const clock = useRef(0);
  useFrame((_, dt) => {
    const t = tilt.current;
    const s = spin.current;
    if (!t || !s) return;
    clock.current += Math.min(dt, 0.05);
    const time = clock.current;
    if (!drawn.current) drawStep(time);
    const entrance = easeOutExpo(Math.min(1, time / 1.8));
    const scale = still ? 1 : lerp(0.78, 1, entrance);
    t.scale.setScalar(scale);
    if (still) {
      t.rotation.set(-0.22, 0, 0);
      s.rotation.y = 0.6;
      return;
    }
    const scroll = typeof window === "undefined" ? 0 : Math.min(1, window.scrollY / Math.max(1, window.innerHeight * 0.9));
    s.rotation.y += dt * 0.16;
    const targetX = -0.2 + pointer.current.y * 0.14 - scroll * 0.4;
    const targetZ = pointer.current.x * 0.1;
    t.rotation.x = lerp(t.rotation.x, targetX, 0.04);
    t.rotation.z = lerp(t.rotation.z, targetZ, 0.04);
    t.position.y = lerp(-0.3, 0, entrance) + Math.sin(time * 0.7) * 0.025 + scroll * 0.3;
  });

  return (
    <group ref={tilt} position={[0, -0.3, 0]} scale={0.78}>
      <group ref={spin} position={[0, -0.34, 0]}>
        <mesh geometry={geo.crown}>
          {inkOn ? <Outlines thickness={0.012} color={ink} transparent opacity={1} clippingPlanes={[sweep]} /> : null}
          <meshPhysicalMaterial ref={(m) => { leathers.current[0] = m; }} color={felt} {...skin} normalScale={[1.6, 1.6]} roughness={gloss} metalness={0} clearcoat={dark ? 0 : 0.35} clearcoatRoughness={0.5} envMapIntensity={dark ? 0.8 : 1.1} />
        </mesh>
        <mesh geometry={geo.brim}>
          {inkOn ? <Outlines thickness={0.012} color={ink} transparent opacity={1} clippingPlanes={[sweep]} /> : null}
          <meshPhysicalMaterial ref={(m) => { leathers.current[1] = m; }} color={felt} {...brimSkin} normalScale={[1.6, 1.6]} roughness={gloss} metalness={0} clearcoat={dark ? 0 : 0.35} clearcoatRoughness={0.5} envMapIntensity={dark ? 0.8 : 1.1} />
        </mesh>
        <mesh geometry={geo.binding}>
          {inkOn ? <Outlines thickness={0.008} color={ink} transparent opacity={1} clippingPlanes={[sweep]} /> : null}
          <meshPhysicalMaterial ref={(m) => { leathers.current[2] = m; }} color={band} {...bandSkin} roughness={0.55} metalness={0} envMapIntensity={0.8} />
        </mesh>
        <mesh geometry={geo.band}>
          {inkOn ? <Outlines thickness={0.008} color={ink} transparent opacity={1} clippingPlanes={[sweep]} /> : null}
          <meshPhysicalMaterial ref={(m) => { leathers.current[3] = m; }} color={band} {...bandSkin} normalScale={[0.7, 0.7]} roughness={0.5} metalness={0.05} clearcoat={0.5} clearcoatRoughness={0.35} envMapIntensity={1} />
        </mesh>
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
export function HatScene({ still, className, onReady }: Props) {
  const tokens = useThemeTokens(TOKENS);
  const ink = tokens["--ink"] || "#000000";
  const felt = tokens["--hat-felt"] || "#5a3b22";
  const band = tokens["--hat-band"] || "#2b1a10";
  const grey = tokens["--brand-grey"] || "#7a7a7a";
  const paper = tokens["--background"] || (ink.toLowerCase() === "#ffffff" ? "#0a0a0a" : "#ffffff");
  const dark = ink.toLowerCase() === "#ffffff";

  const wrap = useRef<HTMLDivElement>(null);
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
        onCreated={({ gl }) => {
          gl.localClippingEnabled = true;
        }}
        camera={{ position: [0, 2.1, 4.6], fov: 30, near: 0.1, far: 20 }}
        style={{ background: "transparent" }}
      >
        <directionalLight position={[2.5, 4.5, 2]} intensity={dark ? 1.2 : 1.8} />
        <directionalLight position={[-2.5, 3, -3]} intensity={dark ? 1.2 : 2.2} />
        <Studio />
        <Suspense fallback={null}>
          <Hat felt={felt} band={band} grey={grey} mark={grey} ink={ink} paper={paper} dark={dark} still={still} onReady={onReady} />
        </Suspense>
        <ContactShadows position={[0, -0.36, 0]} opacity={dark ? 0.5 : 0.32} scale={3.6} blur={2.6} far={1.6} resolution={512} color={ink} frames={160} />
      </Canvas>
    </div>
  );
}
