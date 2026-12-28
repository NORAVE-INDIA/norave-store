"use client";

import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import "@/lib/three/quiet-clock";
import { memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type BufferGeometry, ExtrudeGeometry, type Group, type InstancedMesh, Matrix4, QuadraticBezierCurve3, Shape, ShapeGeometry, SRGBColorSpace, type Texture, TextureLoader, TubeGeometry, Vector3 } from "three";

import { HOOK_LEN, layout, PIECE_H, PIECE_W } from "@/components/sections/trending-rail/rail-layout";
import { newMotion, newParts, type PieceParts, type RailState, register, stepRail } from "@/components/sections/trending-rail/rail-physics";
import type { TrendingItem } from "@/lib/api/trending";
import { formatPrice } from "@/lib/format/price";
import { useThemeTokens } from "@/lib/theme/use-theme-tokens";
import { LoadBoundary } from "@/lib/three/load-boundary";
import { canvasURL } from "@/lib/three/rail-bits";
import { Studio } from "@/lib/three/studio";
import { type GarlandLook, RailGarland, useGarlandLook } from "@/v2/season/rail-garland";

import { beads, sweetheart } from "./curve";
import { footLabel, FOOT_SHAPE, footReady } from "./foot-label";

const TOKENS = ["--her-plate", "--her-stamp", "--her-rod", "--her-pearl", "--her-satin-pink", "--her-satin-blue", "--her-sky"] as const;
type Colours = Record<(typeof TOKENS)[number], string>;
type Shared = { plate: BufferGeometry; photo: BufferGeometry };

const DEPTH = 0.028;
const ROD_R = 0.02;
const DIP = 0.105;
/** The photo inside the frame, 3:4, and how far under the frame's top it starts. */
const PW = 0.87;
const PH = PW / 0.75;
const TOP = 0.055;
const PEARL_R = 0.0135;
/** What is left under the photo, for the name and price. */
const FOOT = PIECE_H - TOP - PH;

/** The satin bow, cut from its own photograph. */
const BOW = { pink: "/brand/women/bow-blush.webp", blue: "/brand/women/bow-turquoise.webp", ratio: 325 / 312 } as const;

function plateGeometry(): BufferGeometry {
  const g = new ExtrudeGeometry(sweetheart(new Shape(), PIECE_W, PIECE_H, -PIECE_W / 2, 0, DIP, 0.1), { depth: DEPTH, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 4, curveSegments: 18 });
  g.translate(0, 0, -DEPTH / 2);
  return g;
}

function photoGeometry(): BufferGeometry {
  const g = new ShapeGeometry(sweetheart(new Shape(), PW, PH, -PW / 2, -TOP, DIP * 0.92, 0.05), 18);
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / PW + 0.5, (position.getY(i) + TOP + PH) / PH);
  return g;
}

/** One pearl every so often along the edge of the photo. */
const SPOTS = beads(0.042, PW + 0.012, PH + 0.012, -(PW + 0.012) / 2, -TOP + 0.006, DIP * 0.92, 0.056);

/** A picture filling its shape from the middle, whatever its own shape is, as object-fit: cover does. */
function useCover(url: string, ratio: number): Texture {
  const loaded = useLoader(TextureLoader, url) as Texture;
  const tex = useMemo(() => {
    const t = loaded.clone();
    const { width, height } = t.image as HTMLImageElement;
    const has = width / height;
    if (has > ratio) {
      t.repeat.set(ratio / has, 1);
      t.offset.set((1 - ratio / has) / 2, 0);
    } else {
      t.repeat.set(1, has / ratio);
      t.offset.set(0, (1 - has / ratio) / 2);
    }
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }, [loaded, ratio]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/** Unlit, so the photo shows exactly as uploaded. */
function Photo({ url, shape }: { url: string; shape: BufferGeometry }) {
  const map = useCover(url, PW / PH);
  return (
    <mesh geometry={shape} position={[0, 0, DEPTH / 2 + 0.014]}>
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
  );
}

/** The bow sits in the dip of the frame. */
function Bow({ colour }: { colour: "pink" | "blue" }) {
  const map = useCover(BOW[colour], BOW.ratio);
  return (
    <mesh position={[0.005, -0.1, DEPTH / 2 + 0.05]}>
      <planeGeometry args={[0.37, 0.37 / BOW.ratio]} />
      <meshBasicMaterial map={map} transparent alphaTest={0.02} toneMapped={false} side={2} />
    </mesh>
  );
}

const Pearl = ({ colour }: { colour: string }) => (
  <meshPhysicalMaterial color={colour} roughness={0.24} metalness={0.08} clearcoat={1} clearcoatRoughness={0.1} iridescence={0.8} iridescenceIOR={1.35} envMapIntensity={0.8} />
);

function Pearls({ colour }: { colour: string }) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const row = mesh.current;
    if (!row) return;
    const m = new Matrix4();
    SPOTS.forEach((p, i) => row.setMatrixAt(i, m.makeTranslation(p.x, p.y, DEPTH / 2 + 0.018)));
    row.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, SPOTS.length]} frustumCulled={false}>
      <sphereGeometry args={[PEARL_R, 14, 10]} />
      <Pearl colour={colour} />
    </instancedMesh>
  );
}

type PieceProps = { item: TrendingItem; index: number; colours: Colours; shared: Shared; onPart: (kind: keyof PieceParts, index: number, g: Group | null) => void };

const Piece = memo(function Piece({ item, index, colours, shared, onPart }: PieceProps) {
  const satin = index % 2 ? "blue" : "pink";
  const url = canvasURL(item.image);
  const stamp = colours["--her-stamp"];
  const label = useMemo(() => footLabel(item.name, formatPrice(item.price_paise), stamp), [item.name, item.price_paise, stamp]);
  useEffect(() => () => label.dispose(), [label]);
  const ribbon = <meshStandardMaterial color={colours[`--her-satin-${satin}`]} roughness={0.55} envMapIntensity={0.45} side={2} />;
  return (
    <group ref={(g) => onPart("slot", index, g)}>
      <group ref={(g) => onPart("swing", index, g)}>
        {/* The ribbon, looped once over the rod, with a pearl on each side to hold its place. */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[ROD_R + 0.006, ROD_R + 0.006, 0.062, 20, 1, true]} />
          {ribbon}
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.058, 0, 0]}>
            <sphereGeometry args={[0.032, 20, 16]} />
            <Pearl colour={colours["--her-pearl"]} />
          </mesh>
        ))}
        <group ref={(g) => onPart("turn", index, g)} position={[0, -HOOK_LEN, 0]}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.012, HOOK_LEN / 2 - 0.045, 0.012 * s + 0.02]} rotation={[0, 0, s * 0.075]}>
              <planeGeometry args={[0.044, HOOK_LEN + 0.07]} />
              {ribbon}
            </mesh>
          ))}
          <mesh geometry={shared.plate}>
            <meshPhysicalMaterial color={colours["--her-plate"]} roughness={0.34} metalness={0.04} clearcoat={1} clearcoatRoughness={0.18} iridescence={0.55} iridescenceIOR={1.3} envMapIntensity={0.9} />
          </mesh>
          <Pearls colour={colours["--her-pearl"]} />
          <mesh position={[0, -TOP - PH - FOOT / 2 + 0.002, DEPTH / 2 + 0.016]}>
            <planeGeometry args={[PW, PW * FOOT_SHAPE]} />
            <meshBasicMaterial map={label} transparent toneMapped={false} />
          </mesh>
          {/* One picture that cannot load leaves the others alone. */}
          {url ? (
            <LoadBoundary fallback={null}>
              <Suspense fallback={null}>
                <Photo url={url} shape={shared.photo} />
              </Suspense>
            </LoadBoundary>
          ) : null}
          <LoadBoundary fallback={null}>
            <Suspense fallback={null}>
              <Bow colour={satin} />
            </Suspense>
          </LoadBoundary>
        </group>
      </group>
    </group>
  );
});

/** A slim pearl rod that rises softly in the middle, with her frosted garland on it in season. The pieces' places, springs and hit test are the store's own rail. */
function Rail({ items, state, colours, garland, onLayout }: { items: TrendingItem[]; state: React.RefObject<RailState>; colours: Colours; garland: GarlandLook; onLayout: (carousel: boolean) => void }) {
  const { viewport, size } = useThree();
  const shared = useMemo<Shared>(() => ({ plate: plateGeometry(), photo: photoGeometry() }), []);
  useEffect(
    () => () => {
      shared.plate.dispose();
      shared.photo.dispose();
    },
    [shared],
  );
  const parts = useRef(newParts());
  const motion = useRef(newMotion());
  const n = items.length;
  const lay = layout(n, viewport.width, viewport.height, size.width / Math.max(viewport.width, 0.001));
  const rodY = viewport.height * 0.4;
  const rise = lay.carousel ? 0 : Math.min(0.16, viewport.height * 0.045);
  const half = viewport.width * 0.6;
  const rod = useMemo(() => new TubeGeometry(new QuadraticBezierCurve3(new Vector3(-half, -rise, 0), new Vector3(0, rise, 0), new Vector3(half, -rise, 0)), 64, ROD_R * lay.scale, 16), [half, rise, lay.scale]);
  useEffect(() => () => rod.dispose(), [rod]);
  const onPart = useCallback((kind: keyof PieceParts, index: number, g: Group | null) => register(parts.current, kind, index, g), []);
  const carousel = lay.carousel;
  useEffect(() => onLayout(carousel), [carousel, onLayout]);
  useFrame((_, delta) => {
    stepRail(state.current, motion.current, parts.current, n, lay, rodY, viewport.width, delta);
    // Each piece follows the rod's arch.
    if (rise > 0) parts.current.slot.forEach((g) => { if (g) g.position.y = rodY - rise * (g.position.x / half) ** 2; });
  });
  return (
    <>
      <mesh geometry={rod} position={[0, rodY, 0]}>
        <meshPhysicalMaterial color={colours["--her-rod"]} roughness={0.22} metalness={0.55} clearcoat={1} iridescence={0.5} envMapIntensity={1.3} />
      </mesh>
      <group position={[0, rodY, 0]}>
        <RailGarland {...garland} hers arch={rise / half ** 2} length={viewport.width * 1.1} radius={ROD_R * lay.scale} pieces={n} at={(i) => motion.current.x[i] ?? 0} swing={(i) => motion.current.swing[i] ?? 0} />
      </group>
      {items.map((item, i) => (
        <Piece key={item.slug} item={item} index={i} colours={colours} shared={shared} onPart={onPart} />
      ))}
    </>
  );
}

/**
 * The women's rail in 3D: pearl frames cut in the house curve, hung by satin from a slim pearl rod, a bow in each dip and
 * the name and price on the frame itself. It takes the place of the store's own scene (trending-rail.tsx), which keeps
 * the springs, the pointer and the keys. Colours follow the theme. Renders only while on screen.
 */
export function RailScene({ items, state, onLayout, className }: { items: TrendingItem[]; state: React.RefObject<RailState>; onLayout: (carousel: boolean) => void; className?: string }) {
  const colours = useThemeTokens(TOKENS);
  const garland = useGarlandLook();
  const wrap = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  // The names are drawn into pictures once, so their letters have to be here first.
  const [letters, setLetters] = useState(false);
  useEffect(() => {
    let gone = false;
    void footReady().finally(() => {
      if (!gone) setLetters(true);
    });
    return () => {
      gone = true;
    };
  }, []);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={wrap} className={className} aria-hidden>
      <Canvas dpr={[1, 1.5]} frameloop={inView ? "always" : "never"} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }} camera={{ position: [0, 0, 8], fov: 30, near: 0.1, far: 30 }} style={{ background: "transparent" }}>
        <directionalLight position={[2.5, 4, 3]} intensity={1.1} />
        <directionalLight position={[-3, 2, 2]} intensity={0.6} color={colours["--her-sky"]} />
        <Studio />
        {letters ? (
          <LoadBoundary fallback={null}>
            <Suspense fallback={null}>
              <Rail items={items} state={state} colours={colours} garland={garland} onLayout={onLayout} />
            </Suspense>
          </LoadBoundary>
        ) : null}
      </Canvas>
    </div>
  );
}
