// The store's turning 3D hat (norave-store: components/brand/hat-scene.tsx and lib/three/hat-geometry.ts), as one
// plain module for the demo pages. Hat.mount(el) fills el with the hat and returns a function that removes it.
// It turns slowly, leans to the pointer, rests while off screen, holds still for people who ask for less motion,
// and shows the ink drawing of the hat where 3D cannot be drawn.
import { ACESFilmicToneMapping, BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, SplineCurve, SRGBColorSpace, TextureLoader, Vector2, WebGLRenderer } from "./vendor/three.module.js";
import { mergeVertices } from "./vendor/BufferGeometryUtils.js";
import { RoomEnvironment } from "./vendor/RoomEnvironment.js";

const OVAL = 1.1;   // hats are oval: a touch longer front to back than side to side
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const sculpt = (geometry, f) => {
  const welded = mergeVertices(geometry, 1e-4), pos = welded.attributes.position, v = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < pos.count; i++) { v.x = pos.getX(i); v.y = pos.getY(i); v.z = pos.getZ(i); f(v); pos.setXYZ(i, v.x, v.y, v.z * OVAL); }
  pos.needsUpdate = true; welded.computeVertexNormals(); geometry.dispose();
  return welded;
};
const lathe = (points, smooth, segments = 288) => {
  const control = points.map(([r, y]) => new Vector2(r, y));
  let profile = [];
  if (smooth) profile = new SplineCurve(control).getPoints(160);
  else {
    for (let i = 0; i < control.length - 1; i++) { const a = control[i], b = control[i + 1], steps = Math.max(1, Math.round(a.distanceTo(b) / 0.012)); for (let k = 0; k < steps; k++) profile.push(a.clone().lerp(b, k / steps)); }
    profile.push(control[control.length - 1].clone());
  }
  for (const v of profile) v.x = Math.max(0, v.x);
  return new LatheGeometry(profile, segments);
};
// A tall crown with a cattleman crease, a wide brim that curls up at the sides, a band, a buckle and the plate for the house mark.
const buildHat = () => {
  const crown = sculpt(lathe([[0.64, 0], [0.63, 0.18], [0.61, 0.38], [0.59, 0.56], [0.57, 0.7], [0.545, 0.8], [0.5, 0.88], [0.42, 0.94], [0.3, 0.975], [0.16, 0.99], [0, 0.995]], true), (v) => {
    v.y -= 0.3 * Math.exp(-((v.x / 0.24) ** 2)) * smoothstep(0.55, 0.95, v.y);
    const front = Math.exp(-(((v.z - 0.4) / 0.3) ** 2)) * smoothstep(0.45, 0.95, v.y);
    v.x *= 1 - 0.3 * front; v.y -= 0.06 * front;
  });
  const curl = (v) => {
    const r = Math.hypot(v.x, v.z) || 1, t = Math.min(1, Math.max(0, (r - 0.62) / 0.53)), side = (v.x * v.x) / (r * r), frontness = (v.z * v.z) / (r * r);
    v.y += 0.4 * t ** 2.2 * (0.12 + 0.88 * side * side); v.y -= 0.045 * t * frontness * (v.z > 0 ? 1 : 0.7);
  };
  const brim = sculpt(lathe([[0.62, 0], [1.15, 0], [1.164, -0.008], [1.15, -0.016], [0.62, -0.016]], false), curl);
  const binding = sculpt(lathe([[1.118, 0.012], [1.15, 0.012], [1.172, 0.004], [1.176, -0.008], [1.172, -0.02], [1.15, -0.028], [1.118, -0.028]], false), curl);
  const band = sculpt(lathe([[0.644, 0.03], [0.664, 0.04], [0.668, 0.15], [0.65, 0.165]], false), () => { });
  const buckle = new BoxGeometry(0.014, 0.11, 0.08); buckle.translate(-0.675, 0.098, 0);
  const plate = new CylinderGeometry(0.676, 0.676, 0.1, 64, 1, true, -0.36, 0.72); plate.translate(0, 0.097, 0); plate.scale(1, 1, OVAL);
  return { crown, brim, binding, band, buckle, plate };
};

// The house mark for the plate on the band: the diamond over the wordmark, always Gelasio.
const FACE = '"V2 Gelasio", Gelasio, Georgia, serif';
const houseMark = (colour) => {
  const w = 1024, h = 256, canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), ctx = canvas.getContext("2d");
  ctx.fillStyle = colour; ctx.font = "500 86px " + FACE; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const word = "NORAVÉ", tracking = 36, widths = [...word].map((c) => ctx.measureText(c).width);
  let x = w / 2 - (widths.reduce((a, b) => a + b, 0) + tracking * (word.length - 1)) / 2;
  [...word].forEach((c, i) => { ctx.fillText(c, x + widths[i] / 2, h * 0.62); x += widths[i] + tracking; });
  ctx.save(); ctx.translate(w / 2, h * 0.2); ctx.rotate(Math.PI / 4); ctx.fillRect(-9, -9, 18, 18); ctx.restore();
  const tex = new CanvasTexture(canvas); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 8;
  return tex;
};
// A soft round shadow on the floor under the hat (the store renders its shadow; a painted one is enough here).
const floorShadow = () => {
  const c = Object.assign(document.createElement("canvas"), { width: 256, height: 256 }), ctx = c.getContext("2d"), g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(0.42, "rgba(0,0,0,0.7)"); g.addColorStop(0.62, "rgba(0,0,0,0.22)"); g.addColorStop(0.8, "rgba(0,0,0,0)");   // gone well inside the plane, so its square never shows
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
};

// The store's hat colours: black felt on a light page, tan felt on a dark one.
const LOOK = { light: { felt: "#161412", band: "#6b4a2b", grey: "#7a7a7a", gloss: 0.5, coat: 0.35, env: 1.1, sun: [1.8, 2.2], shade: 0.32 }, dark: { felt: "#8f6a43", band: "#4a2f1c", grey: "#8f8f8f", gloss: 0.86, coat: 0, env: 0.8, sun: [1.2, 1.2], shade: 0.5 } };
// Is the hat standing on a dark surface? The text colour there tells: light text means a dark surface.
const onDark = (el) => {
  const [r, g, b] = (getComputedStyle(el).color.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
};
const ink = (el) => { el.classList.add("hat-ink"); el.classList.toggle("hat-inv", onDark(el)); el.innerHTML = '<img src="img/hat-ink.webp" alt="">'; return () => (el.innerHTML = ""); };

let leather;   // the three scanned relief maps, loaded once for every hat
const loadLeather = () => (leather ??= Promise.all(["nor", "rough", "ao"].map((n) => new TextureLoader().loadAsync(`img/leather/${n}.jpg`))));
const tiled = ([normal, rough, ao], u, v) => {
  const prep = (t) => { const c = t.clone(); c.wrapS = c.wrapT = RepeatWrapping; c.repeat.set(u, v); c.anisotropy = 8; c.needsUpdate = true; return c; };
  return { normalMap: prep(normal), roughnessMap: prep(rough), aoMap: prep(ao) };
};

function mount(el) {
  el.setAttribute("aria-hidden", "true");
  let renderer;
  try { renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }); } catch { return ink(el); }
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.toneMapping = ACESFilmicToneMapping;
  const canvas = renderer.domElement; el.append(canvas);
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 2.1, 4.6); camera.lookAt(0, -0.05, 0);
  const pmrem = new PMREMGenerator(renderer); scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
  const sun = new DirectionalLight(0xffffff, 1.8), back = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(2.5, 4.5, 2); back.position.set(-2.5, 3, -3); scene.add(sun, back);
  const geo = buildHat(), tilt = new Group(), spin = new Group();
  tilt.rotation.x = -0.2; spin.position.y = -0.34; tilt.add(spin); scene.add(tilt);
  const felt = () => new MeshPhysicalMaterial({ metalness: 0, clearcoatRoughness: 0.5 });
  const mats = { crown: felt(), brim: felt(), binding: new MeshPhysicalMaterial({ roughness: 0.55, metalness: 0, envMapIntensity: 0.8 }), band: new MeshPhysicalMaterial({ roughness: 0.5, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 1 }),
    plate: new MeshPhysicalMaterial({ transparent: true, alphaTest: 0.2, roughness: 0.35, metalness: 0.9, envMapIntensity: 1.2 }), buckle: new MeshStandardMaterial({ roughness: 0.3, metalness: 0.9, envMapIntensity: 1.2 }) };
  for (const k in mats) spin.add(new Mesh(geo[k], mats[k]));
  const shadow = new Mesh(new PlaneGeometry(3.6, 3.6), new MeshBasicMaterial({ map: floorShadow(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.36; shadow.scale.y = OVAL; scene.add(shadow);

  let dead = false, raf = 0, seen = true, last = 0, clock = 0, mark;
  const pointer = { x: 0, y: 0 }, ac = new AbortController();
  const draw = () => renderer.render(scene, camera);
  const paint = () => {   // the colours of the surface the hat stands on: called at the start and when the theme changes
    const L = onDark(el) ? LOOK.dark : LOOK.light;
    for (const m of [mats.crown, mats.brim]) { m.color.set(L.felt); m.roughness = L.gloss; m.clearcoat = L.coat; m.envMapIntensity = L.env; }
    mats.binding.color.set(L.band); mats.band.color.set(L.band); mats.buckle.color.set(L.grey); mats.plate.color.set(L.grey);
    mark?.dispose(); mark = houseMark(L.grey); mats.plate.map = mark; mats.plate.needsUpdate = true;
    sun.intensity = L.sun[0]; back.intensity = L.sun[1]; shadow.material.opacity = L.shade;
    if (still) draw();
  };
  const size = () => {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    // The lens opens just far enough for the whole hat, brim to brim and crown to shadow, whatever the shape of its box.
    camera.fov = (2 * Math.atan(Math.max(1.9, 3.05 / (w / h)) / 2 / 5.08) * 180) / Math.PI;
    camera.updateProjectionMatrix(); if (still) draw();
  };
  const frame = (now) => {
    raf = 0; if (dead || !seen) return;
    const step = Math.min((now - (last || now)) / 1000, 0.05); last = now; clock += step;
    spin.rotation.y += step * 0.16;
    tilt.rotation.x += (-0.2 + pointer.y * 0.14 - tilt.rotation.x) * 0.04;
    tilt.rotation.z += (pointer.x * 0.1 - tilt.rotation.z) * 0.04;
    tilt.position.y = Math.sin(clock * 0.7) * 0.025;
    draw(); raf = requestAnimationFrame(frame);
  };
  const run = () => { if (!still && !raf && seen && !dead) { last = 0; raf = requestAnimationFrame(frame); } };
  const ro = new ResizeObserver(size), io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { rootMargin: "80px" });
  const mo = new MutationObserver(paint);
  ro.observe(el); io.observe(el); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (!still) addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; } }, { passive: true, signal: ac.signal });
  // A lost graphics context (a phone under pressure) leaves the drawing in the hat's place.
  canvas.addEventListener("webglcontextlost", () => { destroy(); ink(el); }, { signal: ac.signal });

  Promise.all([loadLeather(), document.fonts.load("500 86px " + FACE).catch(() => { })]).then(([maps]) => {
    if (dead) return;
    Object.assign(mats.crown, tiled(maps, 5, 1.3)); Object.assign(mats.brim, tiled(maps, 11, 0.8));
    Object.assign(mats.binding, tiled(maps, 10, 0.5)); Object.assign(mats.band, tiled(maps, 10, 0.5));
    mats.crown.normalScale.set(1.6, 1.6); mats.brim.normalScale.set(1.6, 1.6); mats.band.normalScale.set(0.7, 0.7);
    for (const k of ["crown", "brim", "binding", "band"]) mats[k].needsUpdate = true;
    if (still) { tilt.rotation.x = -0.22; spin.rotation.y = 0.6; }
    paint(); size(); draw(); el.classList.add("hat-on"); run();
  }, () => { destroy(); ink(el); });   // the leather could not be fetched: the drawing stands in

  function destroy() {
    if (dead) return; dead = true;
    cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); mo.disconnect(); ac.abort();
    for (const k in geo) geo[k].dispose();
    for (const k in mats) { for (const t of ["map", "normalMap", "roughnessMap", "aoMap"]) mats[k][t]?.dispose(); mats[k].dispose(); }
    shadow.geometry.dispose(); shadow.material.map.dispose(); shadow.material.dispose(); scene.environment.dispose();
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); el.classList.remove("hat-on");
  }
  return destroy;
}
window.Hat = { mount };
