"use client";

import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import "@/lib/three/quiet-clock";
import { memo, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { CatmullRomCurve3, DoubleSide, type Group, type Material, PlaneGeometry, QuadraticBezierCurve3, SRGBColorSpace, type Texture, TextureLoader, TubeGeometry, Vector3 } from "three";

import type { ProductImage } from "@/lib/api/products";
import type { TrendingItem } from "@/lib/api/trending";
import { formatPrice } from "@/lib/format/price";
import { canvasURL, modelURL, priceTag } from "@/lib/three/rail-bits";
import { LoadBoundary } from "@/lib/three/load-boundary";
import { Studio, useLeather } from "@/lib/three/studio";
import { useThemeTokens } from "@/lib/theme/use-theme-tokens";
import { RailGarland, type GarlandLook, useGarlandLook } from "@/v2/season/rail-garland";

import { ASPECT, clamp, type Layout, REST, type Sim, VB_H } from "./clothing-physics";
import { ModelPiece } from "./clothing-model";

/**
 * The clothing rail in 3D (S6g), lit like the hat and the hanging rail: a brushed metal rail, and on it each
 * piece from a chrome hook, on a tan leather shoulder hanger (clothes), a black leather strap with a ring
 * (anything else), or with the hanger already in its photo. A cut-out sits on a gently bowed surface front and
 * back so it takes the light like cloth; a piece with no cut-out hangs as its photo on a dark leather board.
 * Nothing here keeps its own motion: every frame reads the rail's physics (in page pixels) and places the pieces.
 */

const TOKENS = ["--ink", "--hat-felt", "--hat-band", "--brand-grey", "--background"] as const;
type Colours = { dark: string; tan: string; metal: string; paper: string; ink: string };

/** What the scene reads each frame from the rail. */
export type SceneLive = { layout: Layout; sideWidths: readonly number[]; still: boolean };

type Props = {
  items: TrendingItem[];
  sim: React.RefObject<Sim>;
  live: React.RefObject<SceneLive>;
  /** Where the rail's centre sits, in page pixels from the top of the stage. */
  railTop: number;
  className?: string;
};

/** A point of the 200 by 310 drawing box as scene units, the hook's root at the origin. */
const at = (u: number, x: number, y: number, z = 0) => new Vector3((x - 100) * u, -y * u, z * u);

/** A picture's texture, with the colour space the photos were made in. */
function usePicture(url: string): Texture {
  const loaded = useLoader(TextureLoader, url) as Texture;
  const tex = useMemo(() => {
    const t = loaded.clone();
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }, [loaded]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/** A plane bowed slightly towards the camera, its top edge at y = 0, so a flat picture reads as cloth. */
function bowedPlane(w: number, h: number): PlaneGeometry {
  const g = new PlaneGeometry(w, h, 18, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w / 2);
    pos.setZ(i, w * 0.06 * (1 - x * x));
  }
  g.translate(0, -h / 2, 0);
  g.computeVertexNormals();
  return g;
}

type Area = { top: number; height: number };
type FaceProps = { image: ProductImage; u: number; area: Area; back?: boolean; fades: React.RefObject<Material[]> };

/** One face of a cut-out, fitted inside the area under the hardware and hung from its top. */
function CutoutFace({ image, ...rest }: FaceProps) {
  const url = canvasURL(image, 800);
  return url ? <CutoutMesh url={url} {...rest} /> : null;
}

function CutoutMesh({ url, u, area, back, fades }: Omit<FaceProps, "image"> & { url: string }) {
  const tex = usePicture(url);
  const img = tex.image as { width: number; height: number } | undefined;
  const ratio = img && img.height ? img.width / img.height : ASPECT;
  const boxW = VB_H * ASPECT * u;
  const boxH = area.height * u;
  const w = Math.min(boxW, boxH * ratio);
  const h = w / ratio;
  const geo = useMemo(() => bowedPlane(w, h), [w, h]);
  useEffect(() => () => geo.dispose(), [geo]);
  const mat = useRef<Material>(null);
  useEffect(() => {
    const m = mat.current;
    const list = fades.current;
    if (!m || !list) return;
    list.push(m);
    return () => {
      const i = list.indexOf(m);
      if (i >= 0) list.splice(i, 1);
    };
  }, [fades]);
  return (
    <mesh geometry={geo} position={[0, -area.top * u, 0]} rotation={back ? [0, Math.PI, 0] : [0, 0, 0]}>
      <meshStandardMaterial ref={mat} map={tex} transparent alphaTest={0.04} roughness={0.85} metalness={0} envMapIntensity={0.35} />
    </mesh>
  );
}

function Hook({ u, metal }: { u: number; metal: string }) {
  const geo = useMemo(() => {
    const curve = new CatmullRomCurve3([at(u, 100, 36), at(u, 100, 8), at(u, 100.4, -1), at(u, 102.4, -3.6), at(u, 104.8, -2.6), at(u, 105.6, 0)]);
    return new TubeGeometry(curve, 32, 1.3 * u, 8, false);
  }, [u]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial color={metal} roughness={0.22} metalness={0.95} envMapIntensity={1.3} />
    </mesh>
  );
}

/** A tan leather shoulder hanger, the scanned grain on it. */
function LeatherHanger({ u, colour }: { u: number; colour: string }) {
  const skin = useLeather(4, 1);
  const geo = useMemo(() => new TubeGeometry(new QuadraticBezierCurve3(at(u, 38, 57), at(u, 100, 30), at(u, 162, 57)), 40, 4.3 * u, 12, false), [u]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo}>
      <meshPhysicalMaterial color={colour} {...skin} roughness={0.6} clearcoat={0.3} clearcoatRoughness={0.5} envMapIntensity={1} />
    </mesh>
  );
}

/** A folded black leather strap with a chrome ring at its foot. */
function LeatherStrap({ u, colour, metal }: { u: number; colour: string; metal: string }) {
  const skin = useLeather(1, 2);
  return (
    <>
      <mesh position={at(u, 100, 50)}>
        <boxGeometry args={[14 * u, 32 * u, 2.6 * u]} />
        <meshPhysicalMaterial color={colour} {...skin} roughness={0.6} clearcoat={0.25} clearcoatRoughness={0.55} />
      </mesh>
      <mesh position={at(u, 100, 72)}>
        <torusGeometry args={[5.4 * u, 1 * u, 10, 28]} />
        <meshStandardMaterial color={metal} roughness={0.22} metalness={0.95} envMapIntensity={1.3} />
      </mesh>
    </>
  );
}

/** A piece with no cut-out: its photo on a dark leather board. */
function FramedPhoto({ image, u, colour }: { image: ProductImage | null; u: number; colour: string }) {
  const skin = useLeather(2, 2.4);
  const url = canvasURL(image);
  const w = 152 * u;
  const h = w * 1.25;
  return (
    <group position={[0, -78 * u, 0]}>
      <mesh position={[0, -h / 2, 0]}>
        <boxGeometry args={[w, h, 3 * u]} />
        <meshPhysicalMaterial color={colour} {...skin} roughness={0.62} clearcoat={0.25} clearcoatRoughness={0.55} />
      </mesh>
      {url ? (
        <LoadBoundary fallback={null}>
          <Suspense fallback={null}>
            <BoardPhoto url={url} w={w * 0.88} h={h * 0.9} z={1.6 * u} />
          </Suspense>
        </LoadBoundary>
      ) : null}
    </group>
  );
}

function BoardPhoto({ url, w, h, z }: { url: string; w: number; h: number; z: number }) {
  const tex = usePicture(url);
  return (
    <mesh position={[0, -h / 2 - h * 0.055, z]}>
      <planeGeometry args={[w, h]} />
      {/* Unlit, so the photo shows exactly as uploaded: the lights had lifted it well past the file (owner, 8 Dec 2026). */}
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  );
}

function Tag({ text, u, colours }: { text: string; u: number; colours: Colours }) {
  const tex = useMemo(() => priceTag(text, colours.tan, colours.paper), [text, colours.tan, colours.paper]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <>
      <mesh position={at(u, 104, 40)}>
        <cylinderGeometry args={[0.35 * u, 0.35 * u, 14 * u, 6]} />
        <meshStandardMaterial color={colours.metal} roughness={0.8} />
      </mesh>
      <mesh position={at(u, 117, 52, 2)} rotation={[0, 0, -0.18]}>
        <planeGeometry args={[30 * u, 13 * u]} />
        <meshStandardMaterial map={tex} roughness={0.9} side={DoubleSide} />
      </mesh>
    </>
  );
}

/** What a model piece shows if its model cannot load: its front cut-out, or its photo on a board. */
function PictureFallback({ item, u, area, colours }: { item: TrendingItem; u: number; area: Area; colours: Colours }) {
  const front = item.rail?.front ?? null;
  const none = useRef<Material[]>([]);
  if (!front) return <FramedPhoto image={item.image} u={u} colour={colours.dark} />;
  return (
    <LoadBoundary fallback={null}>
      <Suspense fallback={null}>
        <CutoutFace image={front} u={u} area={area} fades={none} />
      </Suspense>
    </LoadBoundary>
  );
}

type PieceProps = { item: TrendingItem; index: number; u: number; k: number; colours: Colours; sim: React.RefObject<Sim>; live: React.RefObject<SceneLive> };

/** One piece, placed every frame from the rail's physics. */
const Piece = memo(function Piece({ item, index, u, k, colours, sim, live }: PieceProps) {
  const slot = useRef<Group>(null);
  const swing = useRef<Group>(null);
  const turn = useRef<Group>(null);
  const side = useRef<Group>(null);
  const tag = useRef<Group>(null);
  const turning = useRef<Material[]>([]);
  const resting = useRef<Material[]>([]);
  const rail = item.rail;
  const hang = rail?.hang ?? "strap";
  const front = rail?.front ?? null;
  const back = rail?.back ?? front;
  const area: Area = hang === "photo" ? { top: 0, height: VB_H } : hang === "hanger" ? { top: 25, height: VB_H - 25 } : { top: 78, height: VB_H - 78 };
  // A 3D model has no hanger of its own, so it always hangs from ours: clothes just under the shoulder hanger.
  const model = modelURL(rail?.model?.url);
  const modelArea: Area = hang === "strap" ? { top: 78, height: VB_H - 78 } : { top: 32, height: VB_H - 32 };

  useFrame(() => {
    const s = sim.current;
    const layout = live.current?.layout;
    if (!slot.current || !s || !layout) return;
    const angle = s.turn[index] ?? REST;
    const e = clamp(1 - angle / REST, 0, 1);
    slot.current.position.x = ((s.x[index] ?? 0) - layout.width / 2) * k;
    if (swing.current) swing.current.rotation.z = (-(s.swing[index] ?? 0) * Math.PI) / 180;
    if (turn.current) turn.current.rotation.y = (angle * Math.PI) / 180;
    if (tag.current) tag.current.rotation.z = (-(s.tag[index] ?? 0) * Math.PI) / 180;
    if (side.current) {
      // The side picture shows while the piece rests, the turning faces once it comes round.
      const sideOn = clamp((0.56 - e) / 0.12, 0, 1);
      side.current.visible = sideOn > 0.01;
      side.current.rotation.y = (Math.min(1, e * 2) * -84 * Math.PI) / 180;
      for (const m of resting.current) m.opacity = sideOn;
      for (const m of turning.current) m.opacity = clamp((e - 0.44) / 0.12, 0, 1);
    }
  });

  return (
    <group ref={slot}>
      <group ref={swing}>
        {hang !== "photo" || !front || model ? <Hook u={u} metal={colours.metal} /> : null}
        {rail?.side && front && !model ? (
          <group ref={side}>
            {hang === "hanger" ? <LeatherHanger u={u} colour={colours.tan} /> : hang === "strap" ? <LeatherStrap u={u} colour={colours.dark} metal={colours.metal} /> : null}
            <LoadBoundary fallback={null}>
              <Suspense fallback={null}>
                <CutoutFace image={rail.side} u={u} area={area} fades={resting} />
              </Suspense>
            </LoadBoundary>
          </group>
        ) : null}
        {model ? (
          <group ref={turn}>
            {hang === "strap" ? <LeatherStrap u={u} colour={colours.dark} metal={colours.metal} /> : <LeatherHanger u={u} colour={colours.tan} />}
            <LoadBoundary fallback={<PictureFallback item={item} u={u} area={area} colours={colours} />}>
              {/* Pictures or the model, never both: while it loads only the hanger shows. Only a model that
                  cannot load at all falls back to the pictures, so the rail never has a gap. */}
              <Suspense fallback={null}>
                <ModelPiece url={model} u={u} area={modelArea} />
              </Suspense>
            </LoadBoundary>
          </group>
        ) : (
          <group ref={turn}>
            {hang === "hanger" && front ? <LeatherHanger u={u} colour={colours.tan} /> : hang === "strap" || !front ? <LeatherStrap u={u} colour={colours.dark} metal={colours.metal} /> : null}
            {front ? (
              <LoadBoundary fallback={null}>
                <Suspense fallback={null}>
                  <CutoutFace image={front} u={u} area={area} fades={turning} />
                  {back ? <CutoutFace image={back} u={u} area={area} back fades={turning} /> : null}
                </Suspense>
              </LoadBoundary>
            ) : (
              <FramedPhoto image={item.image} u={u} colour={colours.dark} />
            )}
          </group>
        )}
        {/* A 3D piece has real depth, so its tag hangs in front of it instead of inside it. */}
        <group ref={tag} position={model ? [0, 0, 34 * u] : undefined}>
          <Tag text={formatPrice(item.price_paise)} u={u} colours={colours} />
        </group>
      </group>
    </group>
  );
});

/** The rail and its pieces. Page pixels become scene units through the canvas size. */
function Rail({ items, sim, live, railTop, h, colours, garland }: { items: TrendingItem[]; sim: React.RefObject<Sim>; live: React.RefObject<SceneLive>; railTop: number; h: number; colours: Colours; garland: GarlandLook }) {
  const { viewport, size } = useThree();
  const k = viewport.width / Math.max(1, size.width);
  const u = (h * k) / VB_H;
  const railY = viewport.height / 2 - railTop * k;
  const radius = 4.6 * u;
  return (
    <group position={[0, railY, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius, radius, viewport.width * 1.1, 28]} />
        <meshStandardMaterial color={colours.metal} roughness={0.22} metalness={0.95} envMapIntensity={1.4} />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[end * (viewport.width / 2 - 12 * k), 0, 0]}>
          <boxGeometry args={[14 * k, radius * 6, radius * 3]} />
          <meshStandardMaterial color={colours.metal} roughness={0.35} metalness={0.9} />
        </mesh>
      ))}
      {/* The season's lights, wound round the rail between its two ends and swung by the pieces' own springs. */}
      <RailGarland
        {...garland}
        length={viewport.width - 56 * k}
        radius={radius}
        pieces={items.length}
        at={(i) => ((sim.current?.x[i] ?? 0) - (live.current?.layout.width ?? 0) / 2) * k}
        swing={(i) => (-(sim.current?.swing[i] ?? 0) * Math.PI) / 180}
      />
      {/* The hooks' root (box y = 4) sits on the rail's centre. */}
      <group position={[0, 4 * u, 0]}>
        {items.map((it, i) => (
          <Piece key={it.slug} item={it} index={i} u={u} k={k} colours={colours} sim={sim} live={live} />
        ))}
      </group>
    </group>
  );
}

/** The clothing rail's canvas. Colours follow the theme; it renders only while on screen. */
export function ClothingScene({ items, sim, live, railTop, h, className }: Props & { h: number }) {
  const tokens = useThemeTokens(TOKENS);
  const colours: Colours = {
    dark: tokens["--hat-felt"] || "#161412",
    tan: tokens["--hat-band"] || "#6b4a2b",
    metal: tokens["--brand-grey"] || "#7a7a7a",
    paper: tokens["--background"] || "#ffffff",
    ink: tokens["--ink"] || "#000000",
  };
  const garland = useGarlandLook();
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
        <directionalLight position={[2.5, 4, 5]} intensity={1.7} />
        <directionalLight position={[-3, 2, -2]} intensity={1.2} />
        <Studio />
        <LoadBoundary fallback={null}>
          <Suspense fallback={null}>
            <Rail items={items} sim={sim} live={live} railTop={railTop} h={h} colours={colours} garland={garland} />
          </Suspense>
        </LoadBoundary>
      </Canvas>
    </div>
  );
}
