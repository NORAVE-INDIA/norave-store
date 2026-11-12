"use client";

import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CanvasTexture, ExtrudeGeometry, type Group, Shape, SRGBColorSpace, type Texture, TextureLoader } from "three";

import { useThemeTokens } from "@/lib/theme/use-theme-tokens";
import { displayFontFamily, Studio, useLeather } from "@/lib/three/studio";
import type { TrendingItem } from "@/lib/api/trending";
import { formatPrice } from "@/lib/format/price";

import { HOOK_LEN, layout, PHOTO_H, PHOTO_W, PIECE_H, PIECE_W } from "./rail-layout";
import { newMotion, newParts, register, stepRail, type PieceParts, type RailState } from "./rail-physics";

const TOKENS = ["--ink", "--hat-felt", "--hat-band", "--brand-grey", "--background"] as const;
const BOARD_DEPTH = 0.03;
const ROD_R = 0.035;

/** A board with rounded corners, hung from the middle of its top edge. */
function boardGeometry(): ExtrudeGeometry {
  const w = PIECE_W;
  const h = PIECE_H;
  const r = 0.06;
  const s = new Shape();
  s.moveTo(-w / 2 + r, 0);
  s.lineTo(w / 2 - r, 0);
  s.quadraticCurveTo(w / 2, 0, w / 2, -r);
  s.lineTo(w / 2, -h + r);
  s.quadraticCurveTo(w / 2, -h, w / 2 - r, -h);
  s.lineTo(-w / 2 + r, -h);
  s.quadraticCurveTo(-w / 2, -h, -w / 2, -h + r);
  s.lineTo(-w / 2, -r);
  s.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
  const g = new ExtrudeGeometry(s, { depth: BOARD_DEPTH, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -BOARD_DEPTH / 2);
  return g;
}

/** The price, drawn on a small paper tag. */
function priceTag(text: string, paper: string, ink: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 256, 112);
  ctx.fillStyle = ink;
  ctx.font = `500 46px ${displayFontFamily()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 140, 60);
  ctx.beginPath();
  ctx.arc(30, 56, 9, 0, Math.PI * 2);
  ctx.fill();
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The product photo, read through the store's own address so the canvas may use it. */
function photoURL(item: TrendingItem): string | null {
  const src = item.image?.sources.find((s) => s.width >= 640)?.src ?? item.image?.sources.at(-1)?.src;
  if (!src) return null;
  try {
    return `/media${new URL(src).pathname}`;
  } catch {
    return null;
  }
}

function Photo({ url }: { url: string }) {
  const loaded = useLoader(TextureLoader, url) as Texture;
  const tex = useMemo(() => {
    const t = loaded.clone();
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }, [loaded]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={[0, -0.13 - PHOTO_H / 2, BOARD_DEPTH / 2 + 0.008]}>
      <planeGeometry args={[PHOTO_W, PHOTO_H]} />
      <meshStandardMaterial map={tex} roughness={1} metalness={0} envMapIntensity={0.15} toneMapped={false} />
    </mesh>
  );
}

type Colours = { felt: string; band: string; metal: string; paper: string; ink: string };

type PieceProps = {
  item: TrendingItem;
  index: number;
  colours: Colours;
  board: ExtrudeGeometry;
  onPart: (kind: keyof PieceParts, index: number, g: Group | null) => void;
};

const Piece = memo(function Piece({ item, index, colours, board, onPart }: PieceProps) {
  const skin = useLeather(3, 3.6);
  const url = photoURL(item);
  const tag = useMemo(() => priceTag(formatPrice(item.price_paise), colours.paper, colours.ink), [item.price_paise, colours.paper, colours.ink]);
  useEffect(() => () => tag.dispose(), [tag]);
  const metal = <meshStandardMaterial color={colours.metal} roughness={0.28} metalness={0.92} envMapIntensity={1.2} />;
  return (
    <group ref={(g) => onPart("slot", index, g)}>
      <group ref={(g) => onPart("swing", index, g)}>
        {/* The hook: a curl over the rod and a shank down to the eyelet. */}
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[ROD_R + 0.012, 0.008, 8, 20, Math.PI]} />
          {metal}
        </mesh>
        <mesh position={[0, -(HOOK_LEN - 0.06) / 2, 0]}>
          <cylinderGeometry args={[0.008, 0.008, HOOK_LEN - 0.06, 8]} />
          {metal}
        </mesh>
        {/* The price tag on a thread from the hook. */}
        <group ref={(g) => onPart("tag", index, g)} position={[0.03, -0.05, 0.03]}>
          <mesh position={[0, -0.05, 0]}>
            <cylinderGeometry args={[0.003, 0.003, 0.1, 6]} />
            <meshStandardMaterial color={colours.metal} roughness={0.8} />
          </mesh>
          <mesh position={[0.1, -0.13, 0]} rotation={[0, 0, -0.12]}>
            <planeGeometry args={[0.26, 0.114]} />
            <meshStandardMaterial map={tag} roughness={0.9} side={2} />
          </mesh>
        </group>
        <group ref={(g) => onPart("turn", index, g)} position={[0, -HOOK_LEN, 0]}>
          <mesh geometry={board}>
            <meshPhysicalMaterial color={colours.felt} {...skin} normalScale={[1.4, 1.4]} roughness={0.62} metalness={0} clearcoat={0.25} clearcoatRoughness={0.55} envMapIntensity={1} />
          </mesh>
          {/* The brass eyelet the hook goes through. */}
          <mesh position={[0, -0.06, BOARD_DEPTH / 2 + 0.004]}>
            <torusGeometry args={[0.026, 0.008, 8, 20]} />
            <meshStandardMaterial color={colours.band} roughness={0.3} metalness={0.85} envMapIntensity={1.2} />
          </mesh>
          {url ? (
            <Suspense fallback={null}>
              <Photo url={url} />
            </Suspense>
          ) : null}
        </group>
      </group>
    </group>
  );
});

/** The rod, the pieces, and the springs that move them. */
function Rail({ items, state, colours, onLayout }: { items: TrendingItem[]; state: React.RefObject<RailState>; colours: Colours; onLayout: (carousel: boolean) => void }) {
  const { viewport, size } = useThree();
  const board = useMemo(() => boardGeometry(), []);
  useEffect(() => () => board.dispose(), [board]);
  const parts = useRef(newParts());
  const motion = useRef(newMotion());
  const n = items.length;
  const lay = layout(n, viewport.width, viewport.height, size.width / Math.max(viewport.width, 0.001));
  // The rod hangs near the top of the stage, so the heading sits just above it and the pieces fall below.
  const rodY = viewport.height * 0.4;
  const rodLen = viewport.width * 1.2;
  const onPart = useCallback((kind: keyof PieceParts, index: number, g: Group | null) => register(parts.current, kind, index, g), []);
  const carousel = lay.carousel;
  useEffect(() => onLayout(carousel), [carousel, onLayout]);

  useFrame((_, delta) => stepRail(state.current, motion.current, parts.current, n, lay, rodY, viewport.width, delta));

  return (
    <>
      <mesh position={[0, rodY, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[ROD_R * lay.scale, ROD_R * lay.scale, rodLen, 24]} />
        <meshStandardMaterial color={colours.metal} roughness={0.25} metalness={0.95} envMapIntensity={1.3} />
      </mesh>
      {items.map((item, i) => (
        <Piece key={item.slug} item={item} index={i} colours={colours} board={board} onPart={onPart} />
      ))}
    </>
  );
}

/**
 * The trending rail in 3D: a metal rod with the starred pieces hanging from
 * hooks on leather boards, each with its price on a paper tag, lit like the
 * hat on the home page. Colours follow the theme. Renders only while on screen.
 */
export function RailScene({ items, state, onLayout, className }: { items: TrendingItem[]; state: React.RefObject<RailState>; onLayout: (carousel: boolean) => void; className?: string }) {
  const tokens = useThemeTokens(TOKENS);
  const colours: Colours = {
    felt: tokens["--hat-felt"] || "#161412",
    band: tokens["--hat-band"] || "#6b4a2b",
    metal: tokens["--brand-grey"] || "#7a7a7a",
    paper: tokens["--background"] || "#ffffff",
    ink: tokens["--ink"] || "#000000",
  };
  const wrap = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrap} className={className} aria-hidden>
      <Canvas dpr={[1, 1.75]} frameloop={inView ? "always" : "never"} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }} camera={{ position: [0, 0, 8], fov: 30, near: 0.1, far: 30 }} style={{ background: "transparent" }}>
        <directionalLight position={[2.5, 4, 3]} intensity={1.6} />
        <directionalLight position={[-3, 2, -2]} intensity={1.4} />
        <Studio />
        <Suspense fallback={null}>
          <Rail items={items} state={state} colours={colours} onLayout={onLayout} />
        </Suspense>
      </Canvas>
    </div>
  );
}
