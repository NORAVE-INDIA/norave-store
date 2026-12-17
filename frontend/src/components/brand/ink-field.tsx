"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import "@/lib/three/quiet-clock";
import { useMemo, useRef } from "react";
import { Color, type ShaderMaterial } from "three";

import { useThemeTokens } from "@/lib/theme/use-theme-tokens";

const TOKENS = ["--ink"] as const;

const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

// Ink in water: slow domain warped noise that the pointer pushes aside as it moves.
const fragment = /* glsl */ `
  uniform float uTime; uniform vec2 uMouse; uniform float uForce; uniform vec3 uColor; uniform float uAlpha; uniform float uAspect;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 p = vUv; p.x *= uAspect;
    vec2 m = uMouse; m.x *= uAspect;
    float d = length(p - m);
    float push = uForce * exp(-d * d * 5.0);
    vec2 dir = d > 0.0001 ? (p - m) / d : vec2(0.0);
    p += dir * push * 0.3;
    float t = uTime * 0.045;
    vec2 q = vec2(fbm(p * 0.9 + t), fbm(p * 0.9 - t * 0.7 + 3.1));
    vec2 r = vec2(fbm(p * 0.9 + 2.0 * q + t * 0.6), fbm(p * 0.9 + 2.0 * q - t * 0.4 + 7.3));
    float n = fbm(p * 0.9 + 2.4 * r);
    n = smoothstep(0.38, 0.95, n);
    float vig = smoothstep(0.0, 0.3, vUv.x) * smoothstep(0.0, 0.3, 1.0 - vUv.x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(0.0, 0.35, 1.0 - vUv.y);
    gl_FragColor = vec4(uColor, n * uAlpha * vig);
    #include <colorspace_fragment>
  }
`;

function Field({ ink, still }: { ink: string; still: boolean }) {
  const mat = useRef<ShaderMaterial>(null);
  const viewport = useThree((s) => s.viewport);
  const size = useThree((s) => s.size);
  const target = useRef({ x: 0.5, y: 0.5, lx: 0.5, ly: 0.5, force: 0 });
  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uMouse: { value: [0.5, 0.5] }, uForce: { value: 0 }, uColor: { value: new Color(ink) }, uAlpha: { value: 0.06 }, uAspect: { value: 1 } }),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  uniforms.uColor.value.set(ink);

  useFrame((state, dt) => {
    const m = mat.current;
    if (!m) return;
    const u = m.uniforms;
    u.uAspect.value = size.width / size.height;
    if (still) return;
    u.uTime.value += Math.min(dt, 0.05);
    const tg = target.current;
    const px = state.pointer.x * 0.5 + 0.5;
    const py = state.pointer.y * 0.5 + 0.5;
    const v = Math.hypot(px - tg.lx, py - tg.ly);
    tg.lx = px;
    tg.ly = py;
    tg.force = Math.min(1, tg.force * 0.94 + v * 6);
    tg.x += (px - tg.x) * 0.08;
    tg.y += (py - tg.y) * 0.08;
    const mouse = u.uMouse.value as number[];
    mouse[0] = tg.x;
    mouse[1] = tg.y;
    u.uForce.value = tg.force;
  });

  return (
    <mesh scale={[viewport.width, viewport.height, 1]}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial ref={mat} vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms} transparent depthWrite={false} />
    </mesh>
  );
}

/**
 * A faint field of ink drifting in water behind the opening words, in the
 * theme's ink colour. The pointer stirs it as it passes. Stays still for
 * people who ask for less motion.
 */
export function InkField({ still, className }: { still: boolean; className?: string }) {
  const tokens = useThemeTokens(TOKENS);
  const ink = tokens["--ink"] || "#000000";
  return (
    <div className={className} aria-hidden>
      <Canvas dpr={1} gl={{ antialias: false, alpha: true, powerPreference: "low-power" }} frameloop={still ? "demand" : "always"} style={{ background: "transparent" }}>
        <Field ink={ink} still={still} />
      </Canvas>
    </div>
  );
}
