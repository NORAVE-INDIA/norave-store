import { AdditiveBlending, BufferAttribute, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from "three";

import type { SeasonLook } from "@/lib/season";
import type { ResolvedTheme } from "@/lib/theme/theme";

import { PALETTE } from "../palette";
import { DAY, type Light, LIGHTS } from "./window-lights";

/** The sky far behind the window's glass and the street's lights in front of it, drawn for window-scene.ts. */

/** Where the hat stands and the camera looks from. The height is what frames it, so every width shows the same. */
export type Place = { eye: [number, number, number]; aim: number; x: number; y: number; scale: number; turn: number; glow: [number, number]; shape: number; /** how far down the picture the lights come, from 1 at its top to -1: on a phone the words stand under the hat */ floor: number };

const NIGHT = "#0c0b0b";

/** A colour exactly as it is written, for the paints below that hand their numbers straight to the screen. */
const asWritten = (hex: string) => new Color(hex).convertLinearToSRGB();

/**
 * Every light in one draw call, each a real lens disc: flat inside, a slightly brighter rim, a soft edge. They come
 * down the picture and sway, arriving above it and gone below it, so none is ever seen to jump. `level` lights them
 * one by one, each in its own turn, from none at 0 to all at 1; `wave` runs through lights already on, each brightening
 * for a moment and settling.
 */
export function lightsMesh(lights: Light[], floor: number) {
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
    uniforms: { time: { value: 0 }, drift: { value: 0 }, floor: { value: floor }, level: { value: 1 }, wave: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 at; attribute vec3 tint; attribute vec4 info; attribute float fall;
      varying vec2 spot; varying vec3 light; varying float soft;
      uniform float time; uniform float drift; uniform float floor; uniform float level; uniform float wave;
      void main() {
        spot = position.xy;
        float turn = fract(info.w * 0.1591549) * 0.8;
        float breath = 0.8 + 0.2 * sin(time * (0.5 + fract(info.w) * 0.9) + info.w * 7.0);
        // From above the picture to below it, then round again; faint at both ends.
        float down = fract(at.y + time * fall);
        float y = 1.45 - down * 2.9;
        light = tint * info.y * breath * smoothstep(1.45, 1.0, abs(y)) * smoothstep(floor, floor + 0.4, y) * smoothstep(turn, turn + 0.2, level);
        light *= 1.0 + 1.6 * smoothstep(turn, turn + 0.1, wave) * (1.0 - smoothstep(turn + 0.1, turn + 0.5, wave));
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
  return { mesh, time: paint.uniforms.time, drift: paint.uniforms.drift, level: paint.uniforms.level, wave: paint.uniforms.wave };
}

/**
 * What is far behind the glass: the street at blue hour, or a pale morning whose sun comes in slowly turning rays. The
 * warm glow keeps its place whatever the width. With `from` it opens as that look's sky and turns to its own.
 */
export function skyMesh(look: SeasonLook, theme: ResolvedTheme, place: Place, from: SeasonLook = look) {
  const night = theme === "dark";
  const tone = night ? (hex: string) => new Color(hex) : asWritten;
  const paints = (of: SeasonLook) => {
    const own = night ? LIGHTS[of] : DAY[of];
    return { sky: tone(own.sky), warm: tone(own.glow) };
  };
  const [was, own] = [paints(from), paints(look)];
  const wide = { value: 1 };
  const time = { value: 0 };
  const paint = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    defines: night ? {} : { DAY: "" },
    uniforms: {
      sky: { value: was.sky.clone() },
      page: { value: tone(night ? NIGHT : PALETTE.light.background) },
      warm: { value: was.warm.clone() },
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
  /** From the sky it opened with to its own, 0 to 1. */
  const turn = (t: number) => {
    paint.uniforms.sky.value.lerpColors(was.sky, own.sky, t);
    paint.uniforms.warm.value.lerpColors(was.warm, own.warm, t);
  };
  return { mesh, time, turn, fit: (shape: number) => (wide.value = shape / place.shape) };
}
