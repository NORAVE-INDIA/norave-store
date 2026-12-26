import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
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
  ShaderMaterial,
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
import { buildHat, disposeHat } from "@/lib/three/hat-geometry";
import { LEATHER } from "@/lib/three/leather";

import { PALETTE } from "../palette";
import { leafMesh } from "./window-leaf";
import { DAY, type Light, LIGHTS, lightsFor, qualityWatch } from "./window-lights";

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
  ledge: "#0d0a08",
  night: "#0c0b0b",
  lamp: "#ffd2a0",
  street: "#6f9bff",
  morning: "#dfe8f2",
  left: "#ff9a4a",
  right: "#ffb872",
  pool: "#f0cf9c",
  shade: "#3a2410",
} as const;

/** Where the hat stands and the camera looks from. The height is what frames it, so every width shows the same. */
type Place = { eye: [number, number, number]; aim: number; x: number; y: number; scale: number; turn: number; glow: [number, number]; shape: number; /** how far down the picture the lights come, from 1 at its top to -1: on a phone the words stand under the hat */ floor: number };
const PLACE: Record<"phone" | "computer", Place> = {
  phone: { eye: [0, 1.7, 6.6], aim: -0.35, x: 0, y: 0.02, scale: 0.92, turn: 0.1, glow: [0.5, 0.6], shape: 390 / 700, floor: -0.42 },
  computer: { eye: [0, 1.55, 5.6], aim: 0.12, x: 1.12, y: -0.34, scale: 0.98, turn: 0, glow: [0.72, 0.4], shape: 1.6, floor: -1.9 },
};

/** Frames drawn out of sight before the scene is shown, so its slow first ones are never seen. */
const WARM_FRAMES = 4;
/** The most points drawn each frame on a computer, so a very large screen stays smooth. */
const MOST_POINTS = 3_000_000;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** A colour exactly as it is written, for the paints below that hand their numbers straight to the screen. */
const asWritten = (hex: string) => new Color(hex).convertLinearToSRGB();

/**
 * Every light in one draw call, each a real lens disc: flat inside, a slightly brighter rim, a soft edge. They come
 * down the picture and sway, arriving above it and gone below it, so none is ever seen to jump.
 */
function lightsMesh(lights: Light[], floor: number) {
  const shape = new InstancedBufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  const colour = new Color();
  const colours = lights.flatMap((l) => colour.set(l.colour).toArray());
  shape.setAttribute("at", new InstancedBufferAttribute(new Float32Array(lights.flatMap((l) => l.at)), 3));
  shape.setAttribute("tint", new InstancedBufferAttribute(new Float32Array(colours), 3));
  shape.setAttribute("info", new InstancedBufferAttribute(new Float32Array(lights.flatMap((l) => [l.size, l.strength, l.soft, l.beat])), 4));
  shape.setAttribute("fall", new InstancedBufferAttribute(new Float32Array(lights.map((l) => l.fall)), 1));
  shape.instanceCount = lights.length;
  const paint = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { time: { value: 0 }, drift: { value: 0 }, floor: { value: floor } },
    vertexShader: /* glsl */ `
      attribute vec3 at; attribute vec3 tint; attribute vec4 info; attribute float fall;
      varying vec2 spot; varying vec3 light; varying float soft;
      uniform float time; uniform float drift; uniform float floor;
      void main() {
        spot = position.xy;
        float breath = 0.8 + 0.2 * sin(time * (0.5 + fract(info.w) * 0.9) + info.w * 7.0);
        // From above the picture to below it, then round again; faint at both ends.
        float down = fract(at.y + time * fall);
        float y = 1.45 - down * 2.9;
        light = tint * info.y * breath * smoothstep(1.45, 1.0, abs(y)) * smoothstep(floor, floor + 0.4, y);
        soft = info.z;
        vec3 here = vec3(at.x + sin(time * 0.21 + info.w) * 0.22 + drift * (0.3 + fall * 9.0), 0.0, at.z);
        vec4 p = modelViewMatrix * vec4(here, 1.0);
        vec4 middle = projectionMatrix * p;
        p.xy += position.xy * info.x;
        gl_Position = projectionMatrix * p;
        gl_Position.y += y * middle.w - middle.y;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 spot; varying vec3 light; varying float soft;
      void main() {
        float r = length(spot);
        float disc = 1.0 - smoothstep(1.0 - soft, 1.0, r);
        gl_FragColor = vec4(light * disc * (0.72 + 0.5 * pow(min(r, 1.0), 5.0)), 1.0);
      }`,
  });
  const mesh = new Mesh(shape, paint);
  mesh.frustumCulled = false;
  return { mesh, time: paint.uniforms.time, drift: paint.uniforms.drift };
}

/**
 * What is far behind the glass: the street at blue hour, or a pale morning whose sun comes in slowly turning rays. The
 * warm glow keeps its place whatever the width.
 */
function skyMesh(look: SeasonLook, theme: ResolvedTheme, place: Place) {
  const night = theme === "dark";
  const own = night ? LIGHTS[look] : DAY[look];
  const tone = night ? (hex: string) => new Color(hex) : asWritten;
  const wide = { value: 1 };
  const time = { value: 0 };
  const paint = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    defines: night ? {} : { DAY: "" },
    uniforms: {
      sky: { value: tone(own.sky) },
      page: { value: tone(night ? PAINT.night : PALETTE.light.background) },
      warm: { value: tone(own.glow) },
      glow: { value: new Vector2(...place.glow) },
      wide,
      time,
    },
    vertexShader: /* glsl */ `
      varying vec2 at; uniform float wide;
      void main() { at = vec2((uv.x - 0.5) * wide + 0.5, uv.y); gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 at; uniform vec3 sky; uniform vec3 page; uniform vec3 warm; uniform vec2 glow; uniform float time;
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float d = length((at - glow) * vec2(1.25, 1.0));
        #ifdef DAY
          vec3 c = mix(page, sky, 0.9 * smoothstep(0.35, 0.9, at.y));
          c = mix(c, warm, 0.8 * exp(-d * d * 3.2));
          vec2 from = at - vec2(1.12, 1.3);
          float turn = atan(from.x, -from.y) * 5.0;
          float rays = 0.5 + 0.28 * sin(turn * 2.3 + time * 0.11) + 0.22 * sin(turn * 5.1 - time * 0.17 + 1.7);
          rays = smoothstep(0.5, 0.95, rays) * smoothstep(1.75, 0.35, length(from));
          c = mix(c, vec3(1.0, 0.992, 0.965), 0.85 * rays);
        #else
          vec3 c = mix(page, sky, smoothstep(0.30, 0.62, at.y) * (1.0 - 0.55 * smoothstep(0.62, 1.0, at.y)) * mix(0.55, 1.0, smoothstep(0.15, 0.7, at.x)));
          c += warm * 0.75 * exp(-d * d * 7.0);
        #endif
        c = mix(page, c, smoothstep(0.0, 0.22, at.y));
        gl_FragColor = vec4(c + (grain(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), paint);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, time, fit: (shape: number) => (wide.value = shape / place.shape) };
}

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

/** The house hat: black leather, a red satin ribbon for Christmas and the house leather band for New Year. */
function hatOn(look: SeasonLook, [normal, rough, ao]: Texture[], spent: { dispose: () => void }[]) {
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
  const band =
    look === "christmas"
      ? new MeshPhysicalMaterial({ color: PAINT.satin, roughness: 0.5, sheen: 1, sheenColor: new Color(PAINT.sheen), sheenRoughness: 0.4, anisotropy: 0.7, side: DoubleSide })
      : new MeshPhysicalMaterial({ color: PAINT.band, ...skin(10, 0.5), roughness: 0.5, clearcoat: 0.5 });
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
  // Closes the hair of a gap where the crown meets the brim, which shows the paper through by day.
  const inside = new Mesh(new CircleGeometry(0.66, 64), new MeshBasicMaterial({ color: PAINT.felt }));
  inside.rotation.x = -Math.PI / 2;
  inside.scale.y = 1.1;
  inside.position.y = -0.01;
  spent.push(inside.geometry, inside.material);
  hat.add(inside);
  return hat;
}

/** Draws the window into `host` until it is disposed. Throws when this browser cannot draw it. */
export async function createWindow(host: HTMLElement, o: Options): Promise<WindowScene> {
  const loader = new TextureLoader();
  const leather = o.hat ? await Promise.all(LEATHER.map((src) => loader.loadAsync(src))) : [];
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

  const sky = skyMesh(o.look, o.theme, place);
  // The far lights are drawn before the ledge, which then lies over them; the near ones after everything, by the lens.
  const all = night ? lightsFor(o.look, o.phone, o.quiet) : [];
  const lights = [all.filter((l) => l.at[2] < 0), all.filter((l) => l.at[2] >= 0)].filter((some) => some.length > 0).map((some) => lightsMesh(some, place.floor));
  lights.forEach((l, i) => (l.mesh.renderOrder = i === 0 ? -7 : 5));
  for (const m of [sky.mesh, ...lights.map((l) => l.mesh)]) {
    spent.push(m.geometry, m.material);
    scene.add(m);
  }

  const hat = new Group();
  hat.position.set(place.x, place.y, 0);
  hat.scale.setScalar(place.scale);
  hat.rotation.set(-0.02, place.turn, 0);
  if (o.hat) hat.add(hatOn(o.look, leather, spent));
  scene.add(hat);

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

  let time = 0;
  const draw = (step: number) => {
    time += step;
    const live = smooth(clamp01(time / 2.5));
    const follow = 1 - Math.exp(-step * 3);
    lean.x += (lean.toX - lean.x) * follow;
    lean.y += (lean.toY - lean.y) * follow;
    hat.rotation.set(-0.02 + lean.y * 0.05 * live, place.turn + (Math.sin(time * 0.25) * 0.12 + lean.x * 0.12) * live, 0);
    lamp.position.x = place.x + 0.9 + lean.x * 0.9 * live;
    sky.time.value = time;
    air.push *= Math.exp(-step * 1.6);
    air.drift += air.push * 0.9 * step;
    air.time += (live + Math.abs(air.push) * 2.5) * step;
    leaf.move(air.time, air.drift);
    // The same air carries the lights.
    for (const l of lights) {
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
    draw(playing ? Math.min(ms, 50) / 1000 : 0);
    if (!playing) {
      if (++warm === WARM_FRAMES) o.onReady?.();
      if (warm >= WARM_FRAMES) stop();
      return;
    }
    const next = watch(ms);
    if (next === "still") giveUp();
    else if (next === "plain") renderer.shadowMap.autoUpdate = false; // the hat's shadow stays where it lies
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
      if (!handheld) window.addEventListener("pointermove", onMove, { passive: true });
      run();
    },
    dispose: () => {
      gone = true;
      stop();
      size.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("webglcontextlost", onLost);
      spent.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
