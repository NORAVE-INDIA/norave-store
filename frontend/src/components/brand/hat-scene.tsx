"use client";

import { ContactShadows } from "@react-three/drei";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { CanvasTexture, type Group, PMREMGenerator, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { buildHat, disposeHat } from "@/lib/three/hat-geometry";
import { useThemeTokens } from "@/lib/theme/use-theme-tokens";

const TOKENS = ["--ink", "--hat-felt", "--hat-band", "--brand-grey"] as const;

type Props = { still: boolean; className?: string };

/** The family the display token resolves to, as a real name the canvas can use. */
function displayFontFamily(): string {
  const probe = document.createElement("span");
  probe.style.fontFamily = "var(--font-display)";
  document.body.appendChild(probe);
  const family = getComputedStyle(probe).fontFamily;
  probe.remove();
  return family || "serif";
}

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

/** Soft studio light from every side, built in memory, so the felt and leather shade like a real still life. */
function Studio() {
  const gl = useThree((s) => s.gl);
  const env = useMemo(() => {
    const pmrem = new PMREMGenerator(gl);
    const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    return texture;
  }, [gl]);
  useEffect(() => () => env.dispose(), [env]);
  return <primitive attach="environment" object={env} />;
}

// Real pebbled leather, scanned (Poly Haven, CC0, see public/textures/leather/LICENCE.txt): relief only, the colour is the theme's.
const LEATHER = ["/textures/leather/nor_gl.jpg", "/textures/leather/rough.jpg", "/textures/leather/ao.jpg"];

/** The scanned leather maps, tiled around the hat. */
function useLeather(repeatU: number, repeatV: number) {
  const [normal, rough, ao] = useLoader(TextureLoader, LEATHER);
  return useMemo(() => {
    const prep = (t: Texture) => {
      const c = t.clone();
      c.wrapS = c.wrapT = RepeatWrapping;
      c.repeat.set(repeatU, repeatV);
      c.anisotropy = 8;
      c.needsUpdate = true;
      return c;
    };
    return { normalMap: prep(normal), roughnessMap: prep(rough), aoMap: prep(ao) };
  }, [normal, rough, ao, repeatU, repeatV]);
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The hat itself: rises in once, turns slowly, leans with the pointer and tips as the page scrolls. */
function Hat({ felt, band, grey, mark, dark, still }: { felt: string; band: string; grey: string; mark: string; dark: boolean; still: boolean }) {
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

  const clock = useRef(0);
  useFrame((_, dt) => {
    const t = tilt.current;
    const s = spin.current;
    if (!t || !s) return;
    clock.current += Math.min(dt, 0.05);
    const time = clock.current;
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
          <meshPhysicalMaterial color={felt} {...skin} normalScale={[1.6, 1.6]} roughness={gloss} metalness={0} clearcoat={dark ? 0 : 0.35} clearcoatRoughness={0.5} envMapIntensity={dark ? 0.8 : 1.1} />
        </mesh>
        <mesh geometry={geo.brim}>
          <meshPhysicalMaterial color={felt} {...brimSkin} normalScale={[1.6, 1.6]} roughness={gloss} metalness={0} clearcoat={dark ? 0 : 0.35} clearcoatRoughness={0.5} envMapIntensity={dark ? 0.8 : 1.1} />
        </mesh>
        <mesh geometry={geo.binding}>
          <meshPhysicalMaterial color={band} {...bandSkin} roughness={0.55} metalness={0} envMapIntensity={0.8} />
        </mesh>
        <mesh geometry={geo.band}>
          <meshPhysicalMaterial color={band} {...bandSkin} normalScale={[0.7, 0.7]} roughness={0.5} metalness={0.05} clearcoat={0.5} clearcoatRoughness={0.35} envMapIntensity={1} />
        </mesh>
        <mesh geometry={geo.plate}>
          <meshPhysicalMaterial map={logo} transparent alphaTest={0.2} roughness={0.35} metalness={0.9} color={grey} envMapIntensity={1.2} />
        </mesh>
        <mesh geometry={geo.buckle}>
          <meshStandardMaterial color={grey} roughness={0.3} metalness={0.9} envMapIntensity={1.2} />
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
export function HatScene({ still, className }: Props) {
  const tokens = useThemeTokens(TOKENS);
  const ink = tokens["--ink"] || "#000000";
  const felt = tokens["--hat-felt"] || "#5a3b22";
  const band = tokens["--hat-band"] || "#2b1a10";
  const grey = tokens["--brand-grey"] || "#7a7a7a";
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
        camera={{ position: [0, 2.1, 4.6], fov: 30, near: 0.1, far: 20 }}
        style={{ background: "transparent" }}
      >
        <directionalLight position={[2.5, 4.5, 2]} intensity={dark ? 1.2 : 1.8} />
        <directionalLight position={[-2.5, 3, -3]} intensity={dark ? 1.2 : 2.2} />
        <Studio />
        <Suspense fallback={null}>
          <Hat felt={felt} band={band} grey={grey} mark={grey} dark={dark} still={still} />
        </Suspense>
        <ContactShadows position={[0, -0.36, 0]} opacity={dark ? 0.5 : 0.32} scale={3.6} blur={2.6} far={1.6} resolution={512} color={ink} frames={160} />
      </Canvas>
    </div>
  );
}
