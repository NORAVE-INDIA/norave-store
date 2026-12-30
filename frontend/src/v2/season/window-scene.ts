import {
  ACESFilmicToneMapping,
  type BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  RepeatWrapping,
  Scene,
  ShadowMaterial,
  SpotLight,
  type Texture,
  TextureLoader,
  Vector2,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { isHandheld } from "@/lib/is-handheld";
import type { SeasonLook } from "@/lib/season";
import type { ResolvedTheme } from "@/lib/theme/theme";
import { buildHat, disposeHat, HAT_TURN } from "@/lib/three/hat-geometry";
import { LEATHER } from "@/lib/three/leather";
import { houseMark } from "@/lib/three/lettering";

import { leafMesh } from "./window-leaf";
import { LIGHTS, lightsFor, qualityWatch } from "./window-lights";
import { lightsMesh, type Place, skyMesh } from "./window-sky";
import { type Turn, type TurnState, turnAt } from "./window-turn";

/**
 * The lit window (W3): the house hat on a dark ledge under a warm lamp, the street's lights out of focus far behind.
 * By day the morning sun comes in and the hat stands on the page's own paper. Gold leaf falls in both. Drawn with
 * three itself, not the React renderer the other scenes use: the still pictures are taken from this same file
 * (scripts/season-stills.mjs), so the 3D takes over from them without a jump. At its first moment nothing moves yet;
 * movement grows from there.
 */
export type WindowLook = { look: SeasonLook; theme: ResolvedTheme; phone: boolean; quiet: boolean; /** The house hat stands on the ledge; without it a piece's own photo does. */ hat: boolean };
export type WindowScene = { /** Starts the movement, once the scene is on show. */ play: () => void; dispose: () => void };

type Options = WindowLook & {
  /** One picture and no movement, for the stills. */
  still?: boolean;
  /** The window arrives by turning (W5): the whole moment at midnight, or a wave through its lights once for a later visitor. */
  turn?: Turn | null;
  /** The new lights begin to come up: the opening's words change with them. */
  onRise?: () => void;
  /** The turn is over. Early when the shopper hurried it before the new lights began to come up (W6). */
  onEnd?: (early: boolean) => void;
  /** The scene has drawn itself and can be shown. */
  onReady?: () => void;
  /** This device cannot keep up, or lost the drawing: show the still picture again. */
  onGiveUp?: () => void;
};

/** Leather, satin, ledge and lamp. The lights' own colours are in window-lights.ts. */
const PAINT = {
  felt: "#17130f",
  band: "#6b4a2b",
  satin: "#7d0d0c",
  sheen: "#d8402c",
  silver: "#e6e1d8",
  ledge: "#0d0a08",
  lamp: "#ffd2a0",
  street: "#6f9bff",
  morning: "#dfe8f2",
  left: "#ff9a4a",
  right: "#ffb872",
  pool: "#f0cf9c",
  shade: "#3a2410",
} as const;

/** Where everything stands on each screen. */
const PLACE: Record<"phone" | "computer", Place> = {
  phone: { eye: [0, 1.7, 6.6], aim: -0.35, x: 0, y: 0.02, scale: 0.56, turn: 0.1, glow: [0.5, 0.6], shape: 390 / 700, floor: -0.42 },
  computer: { eye: [0, 1.55, 5.6], aim: 0.12, x: 1.12, y: -0.34, scale: 0.98, turn: 0, glow: [0.72, 0.4], shape: 1.6, floor: -1.9 },
};

/** Frames drawn out of sight before the scene is shown, so its slow first ones are never seen. */
const WARM_FRAMES = 4;
/** On a device that struggles the hat's shadow is drawn anew only once in so many frames, so it still follows the turning hat. */
const SHADOW_EVERY = 8;
/** The most points drawn each frame on a computer, so a very large screen stays smooth. */
const MOST_POINTS = 3_000_000;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** A round pool that fades to nothing around its middle, for the ledge's edges and the lamp's light. Soft on paper, where an edge would show. */
function poolTexture(x: number, y: number, reach: number, soft: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const fade = ctx.createRadialGradient(x, y, 4, x, y, reach);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(0.4, "#9a9a9a");
  if (soft) fade.addColorStop(0.72, "#262626");
  fade.addColorStop(1, "#000");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  return new CanvasTexture(canvas);
}

const satin = (fades = false) =>
  new MeshPhysicalMaterial({ color: PAINT.satin, roughness: 0.5, sheen: 1, sheenColor: new Color(PAINT.sheen), sheenRoughness: 0.4, anisotropy: 0.7, side: DoubleSide, transparent: fades });

/**
 * The house hat: black leather, a red satin ribbon for Christmas and the house leather band for New Year. `tied` lays
 * the Christmas ribbon over the band, for the midnight turn to take off.
 */
function hatOn(look: SeasonLook, [normal, rough, ao]: Texture[], spent: { dispose: () => void }[], tied = false) {
  const shape = buildHat();
  spent.push({ dispose: () => disposeHat(shape) });
  const skin = (u: number, v: number): MeshPhysicalMaterialParameters => {
    const [normalMap, roughnessMap, aoMap] = [normal, rough, ao].map((t) => {
      const own = t.clone();
      own.wrapS = own.wrapT = RepeatWrapping;
      own.repeat.set(u, v);
      own.anisotropy = 8;
      spent.push(own);
      return own;
    });
    return { normalMap, roughnessMap, aoMap };
  };
  const felt = (u: number, v: number) =>
    new MeshPhysicalMaterial({ color: PAINT.felt, ...skin(u, v), normalScale: new Vector2(1.5, 1.5), roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.42 });
  const band = look === "christmas" ? satin() : new MeshPhysicalMaterial({ color: PAINT.band, ...skin(10, 0.5), roughness: 0.5, clearcoat: 0.5 });
  const hat = new Group();
  for (const [part, paint] of [
    [shape.crown, felt(5, 1.3)],
    [shape.brim, felt(11, 0.8)],
    [shape.binding, new MeshPhysicalMaterial({ color: PAINT.band, ...skin(10, 0.5), roughness: 0.55 })],
    [shape.band, band],
  ] as const) {
    const mesh = new Mesh(part, paint);
    mesh.castShadow = mesh.receiveShadow = true;
    spent.push(paint);
    hat.add(mesh);
  }
  // The house mark on the front of the band, as on the everyday hat but larger, to be read from this far. Less of a metal
  // than there: the street is dark, and a true metal would only mirror it.
  const mark = houseMark(PAINT.silver);
  mark.repeat.set(0.74, 0.74);
  mark.offset.set(0.13, 0.145);
  const silver = new MeshPhysicalMaterial({ map: mark, roughness: 0.35, metalness: 0.5, transparent: true, alphaTest: 0.2 });
  spent.push(mark, silver);
  hat.add(new Mesh(shape.plate, silver));
  // Closes the hair of a gap where the crown meets the brim, which shows the paper through by day.
  const inside = new Mesh(new CircleGeometry(0.66, 64), new MeshBasicMaterial({ color: PAINT.felt }));
  inside.rotation.x = -Math.PI / 2;
  inside.scale.y = 1.1;
  inside.position.y = -0.01;
  spent.push(inside.geometry, inside.material);
  hat.add(inside);
  if (tied) {
    // A hair wider than the band under it, so the two never share a place.
    const ribbon = new Mesh(shape.band, satin(true));
    ribbon.name = RIBBON;
    ribbon.scale.set(TIED, 1, TIED);
    ribbon.castShadow = true;
    spent.push(ribbon.material);
    hat.add(ribbon);
  }
  return hat;
}

const RIBBON = "ribbon";
const TIED = 1.004;
/** What ends the turn at once (section 6): the shopper has somewhere to be. */
const HURRY = ["pointerdown", "keydown", "wheel", "touchmove", "scroll"] as const;

/** Draws the window into `host` until it is disposed. Throws when this browser cannot draw it. */
export async function createWindow(host: HTMLElement, o: Options): Promise<WindowScene> {
  const loader = new TextureLoader();
  const leather = o.hat ? await Promise.all(LEATHER.map((src) => loader.loadAsync(src))) : [];
  if (o.hat) await document.fonts.ready; // the mark on its band is written in the store's own font
  const night = o.theme === "dark";
  const place = o.phone ? PLACE.phone : PLACE.computer;
  const spent: { dispose: () => void }[] = [...leather];

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.className = "absolute inset-0 size-full";

  const scene = new Scene();
  const room = new RoomEnvironment();
  const studio = new PMREMGenerator(renderer);
  const environment = studio.fromScene(room, 0.04);
  studio.dispose();
  room.dispose();
  spent.push(environment);
  scene.environment = environment.texture;
  scene.environmentIntensity = night ? 0.28 : 0.5;

  const camera = new PerspectiveCamera(30, 1, 0.1, 60);
  camera.position.set(...place.eye);
  camera.lookAt(0, place.aim, 0);

  const turn = o.turn ?? null;
  // At midnight the window opens as the Christmas one: its sky, its lights and its ribbon, all still there.
  const before = turn === "midnight" ? "christmas" : o.look;
  const sky = skyMesh(o.look, o.theme, place, before);
  // The far lights are drawn before the ledge, which then lies over them; the near ones after everything, by the lens.
  const lit = (look: SeasonLook) => {
    const all = night ? lightsFor(look, o.phone, o.quiet) : [];
    const made = [all.filter((l) => l.at[2] < 0), all.filter((l) => l.at[2] >= 0)].filter((some) => some.length > 0).map((some) => lightsMesh(some, place.floor));
    made.forEach((l, i) => (l.mesh.renderOrder = i === 0 ? -7 : 5));
    return made;
  };
  const lights = lit(o.look);
  const old = before === o.look ? [] : lit(before);
  for (const m of [sky.mesh, ...[...old, ...lights].map((l) => l.mesh)]) {
    spent.push(m.geometry, m.material);
    scene.add(m);
  }

  const hat = new Group();
  hat.position.set(place.x, place.y, 0);
  hat.scale.setScalar(place.scale);
  hat.rotation.set(-0.02, place.turn, 0);
  if (o.hat) hat.add(hatOn(o.look, leather, spent, turn === "midnight"));
  scene.add(hat);
  const ribbon = hat.getObjectByName(RIBBON) as Mesh<BufferGeometry, MeshPhysicalMaterial> | undefined;

  const leaf = leafMesh(o.look, { room: environment.texture, x: place.x, ground: place.y - 0.07, night, phone: o.phone, quiet: o.quiet });
  spent.push(leaf.mesh, leaf.mesh.geometry, leaf.mesh.material);
  scene.add(leaf.mesh);

  // At night a dark polished ledge that fades into the street; by day only the lamp's pool and the hat's own shadow lie
  // on the paper.
  const pool = night ? poolTexture(o.phone ? 128 : 137, 118, 70, false) : poolTexture(128, 128, 128, true);
  const flat = night ? new PlaneGeometry(30, 7) : new PlaneGeometry(6.4, 4.2);
  const ground = night
    ? [new MeshPhysicalMaterial({ color: PAINT.ledge, roughness: 0.62, envMapIntensity: 0.5, transparent: true, opacity: 0.95, alphaMap: pool })]
    : [new MeshBasicMaterial({ color: PAINT.pool, transparent: true, opacity: 0.6, alphaMap: pool, toneMapped: false, depthWrite: false }), new ShadowMaterial({ color: PAINT.shade, opacity: 0.2 })];
  spent.push(pool, flat, ...ground);
  ground.forEach((paint, i) => {
    const mesh = new Mesh(flat, paint);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(night ? 0 : place.x, place.y - 0.07 + i * 0.001, night ? 0.6 : 0.2);
    mesh.receiveShadow = true;
    mesh.renderOrder = -6 + i;
    scene.add(mesh);
  });

  const lamp = new SpotLight(PAINT.lamp, 62, 14, 0.42, 0.85, 1.7);
  lamp.position.set(place.x + 0.9, 4.2, 2.4);
  lamp.target = hat;
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.radius = night ? 7 : 14;
  lamp.shadow.bias = -0.0008;
  const street = new DirectionalLight(night ? PAINT.street : PAINT.morning, night ? LIGHTS[o.look].moon : 0.9);
  street.position.set(-4, 2.2, -3);
  const left = new PointLight(PAINT.left, 3.2, 6);
  left.position.set(place.x - 2, 0.5, -1.4);
  const right = new PointLight(PAINT.right, 5, 6);
  right.position.set(place.x + 2, 0.9, -1.2);
  scene.add(lamp, street, left, right);
  spent.push(lamp, street, left, right);

  const handheld = isHandheld();
  let sharp = 2;
  const fit = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    const most = o.still ? window.devicePixelRatio : handheld ? 1.5 : Math.max(1, Math.sqrt(MOST_POINTS / (w * h)));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, most, sharp));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    sky.fit(camera.aspect);
  };
  fit();

  // The lamp and the hat lean towards the pointer a little, on a computer.
  const lean = { x: 0, y: 0, toX: 0, toY: 0 };
  // A moving pointer stirs the air, and the falling leaf goes with it until the air is still again.
  const air = { push: 0, drift: 0, time: 0 };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    air.push = Math.max(-1, Math.min(1, air.push + (e.movementX / window.innerWidth) * 3));
    lean.toX = (e.clientX / window.innerWidth) * 2 - 1;
    lean.toY = (e.clientY / window.innerHeight) * 2 - 1;
  };

  // The turn (W5). Without one the window is its own look from the first frame.
  const turning = { on: turn !== null, at: 0, rush: false, risen: false, early: false };
  const moon = (look: SeasonLook) => (night ? LIGHTS[look].moon : 0.9);
  const stand = ({ old: left, slip, fresh, wave }: TurnState) => {
    for (const l of lights) {
      l.level.value = fresh;
      l.wave.value = wave;
    }
    for (const l of old) l.level.value = left;
    if (turn !== "midnight") return;
    sky.turn(fresh);
    street.intensity = moon(before) + (moon(o.look) - moon(before)) * fresh;
    if (!ribbon) return;
    // It loosens first, then lifts off the crown, leaning, and is gone before the new lights come.
    const loose = smooth(clamp01(slip / 0.45)) * 0.1;
    const up = clamp01((slip - 0.25) / 0.75);
    ribbon.scale.set(TIED + loose, 1, TIED + loose);
    ribbon.position.y = up * up * 0.9;
    ribbon.rotation.set(-0.1 * up, 0, 0.18 * up);
    ribbon.material.opacity = 1 - smooth(clamp01((slip - 0.55) / 0.45));
    ribbon.visible = slip < 1;
  };
  const hurry = () => {
    if (!turning.risen) turning.early = true;
    turning.rush = true;
  };
  const settled = () => HURRY.forEach((e) => window.removeEventListener(e, hurry));
  stand(turnAt(turn, 0));

  let time = 0;
  let spun = 0;
  const draw = (step: number) => {
    time += step;
    if (turning.on) {
      // Ended by the shopper, it runs to its end in a moment: a quick fade, never a jump.
      turning.at += step * (turning.rush ? 14 : 1);
      const now = turnAt(turn, turning.at);
      stand(now);
      if (now.fresh > 0 && !turning.risen) {
        turning.risen = true;
        o.onRise?.();
      }
      if (now.done) {
        turning.on = false;
        settled();
        for (const l of old) l.mesh.visible = false;
        o.onEnd?.(turning.early);
      }
    }
    const live = smooth(clamp01(time / 2.5));
    const follow = 1 - Math.exp(-step * 3);
    lean.x += (lean.toX - lean.x) * follow;
    lean.y += (lean.toY - lean.y) * follow;
    spun += step * HAT_TURN * live;
    hat.rotation.set(-0.02 + lean.y * 0.05 * live, place.turn + spun + lean.x * 0.12 * live, 0);
    lamp.position.x = place.x + 0.9 + lean.x * 0.9 * live;
    sky.time.value = time;
    air.push *= Math.exp(-step * 1.6);
    air.drift += air.push * 0.9 * step;
    air.time += (live + Math.abs(air.push) * 2.5) * step;
    leaf.move(air.time, air.drift);
    // The same air carries the lights, the ones going out at midnight too.
    for (const l of [...old, ...lights]) {
      l.time.value = air.time;
      l.drift.value = air.drift;
    }
    renderer.render(scene, camera);
  };

  let gone = false;
  let frame = 0;
  let playing = false;
  let shown = true;
  let warm = 0;
  let last = 0;
  let drawn = 0;
  const watch = qualityWatch();

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const giveUp = () => {
    if (gone) return;
    stop();
    gone = true;
    o.onGiveUp?.();
  };
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const ms = last ? now - last : 0;
    last = now;
    if (++drawn % SHADOW_EVERY === 0) renderer.shadowMap.needsUpdate = true; // only matters once it no longer updates by itself
    draw(playing ? Math.min(ms, 50) / 1000 : 0);
    if (!playing) {
      if (++warm === WARM_FRAMES) o.onReady?.();
      if (warm >= WARM_FRAMES) stop();
      return;
    }
    const next = watch(ms);
    if (next === "still") giveUp();
    else if (next === "plain") renderer.shadowMap.autoUpdate = false;
    else if (next === "soft") {
      sharp = 1;
      fit();
    }
  };
  /** Draws only while the window is on screen. */
  const run = () => {
    if (gone || frame || !shown) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  };

  const size = new ResizeObserver(() => {
    fit();
    if (!frame) renderer.render(scene, camera);
  });
  const seen = new IntersectionObserver(([e]) => {
    shown = e.isIntersecting;
    if (shown && (playing || warm < WARM_FRAMES)) run();
    else stop();
  });
  const onLost = (e: Event) => {
    e.preventDefault();
    giveUp();
  };

  host.append(canvas);
  if (o.still) draw(0);
  else {
    canvas.addEventListener("webglcontextlost", onLost);
    size.observe(host);
    seen.observe(host);
    run();
  }

  return {
    play: () => {
      if (playing) return;
      playing = true;
      if (turning.on) HURRY.forEach((e) => window.addEventListener(e, hurry, { passive: true }));
      if (!handheld) window.addEventListener("pointermove", onMove, { passive: true });
      run();
    },
    dispose: () => {
      gone = true;
      stop();
      size.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onMove);
      settled();
      canvas.removeEventListener("webglcontextlost", onLost);
      spent.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
