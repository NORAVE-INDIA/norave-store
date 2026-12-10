"use client";

import { motion, useAnimationFrame, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { ease } from "@/v2/motion";

import type { VoicePhase } from "./voice";
import { loudness, VoiceRing } from "./voice-ring";

/** The voice is followed at once going up and let go slowly, as the ring of bars does. */
const RISE = 0.5;
const FALL = 0.08;

const VERTEX = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

// A glass orb: a glowing rim with a soft glow inside, round while quiet. Noise is read from the direction, not the
// angle, so the rim has no seam; the voice (uLoud) swells it, ripples it and widens its halo; while the words are found
// (uHear) a light runs round. The two colours drift across it by position, never by angle, so it shows no wedges.
// On a light page (dark ink, `day`) the halo and glass are fainter and the ink mixes in less, so it never reads as a smudge.
const FRAGMENT = `precision mediump float;
uniform vec2 uRes;uniform float uTime,uLoud,uHear;uniform vec3 uA,uB;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
void main(){
vec2 p=(gl_FragCoord.xy*2.-uRes)/min(uRes.x,uRes.y);
float r=length(p),a=atan(p.y,p.x);vec2 d=vec2(cos(a),sin(a));float t=uTime;
float w=(n(d*1.3+vec2(t*.5,-t*.35))+.5*n(d*2.6-vec2(t*.8,t*.6)))/1.5-.5;
float R=.5+.12*uLoud+w*(.02+.1*uLoud);float e=r-R;
float rim=exp(-abs(e)*mix(26.,15.,uLoud));
float day=1.-dot(uB,vec3(.3,.59,.11));
float halo=exp(-max(e,0.)*6.)*.28*(.3+uLoud)*mix(1.,.3,day);
float glass=exp(-max(-e,0.)*5.)*step(e,0.)*(.12+.18*uLoud)*mix(1.,.4,day);
float run=pow(.5+.5*cos(a-t*4.),8.)*uHear;
vec3 c=mix(uA,uB,(.5+.5*sin(p.x*2.2+t*.9)*cos(p.y*1.8-t*.6))*mix(.6,.2,day));
float al=clamp(rim*(.85+run)+halo+glass,0.,1.);
gl_FragColor=vec4(c*al,al);}`;

type Gl = {
  gl: WebGLRenderingContext;
  res: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  loud: WebGLUniformLocation | null;
  hear: WebGLUniformLocation | null;
  a: WebGLUniformLocation | null;
  b: WebGLUniformLocation | null;
};

/** A computed CSS colour ("rgb(179, 38, 30)", or "color(srgb 0.7 0.15 0.12)") as 0 to 1 channels. */
export function channels(css: string): [number, number, number] {
  const v = (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  if (v.length < 3 || v.some(Number.isNaN)) return [0, 0, 0];
  const scale = css.startsWith("color(") ? 1 : 255;
  return [v[0] / scale, v[1] / scale, v[2] / scale];
}

function shader(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
}

function setUp(canvas: HTMLCanvasElement): Gl | null {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: true });
  if (!gl) return null;
  const vs = shader(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = shader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  // One triangle that covers the whole canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = (name: string) => gl.getUniformLocation(prog, name);
  return { gl, res: u("uRes"), time: u("uTime"), loud: u("uLoud"), hear: u("uHear"), a: u("uA"), b: u("uB") };
}

/**
 * The orb that takes the mic's place while it listens (owner, 11 Dec 2026, after the voice powered orb on 21st.dev):
 * a glowing rim in the house highlight and the ink that ripples, swells and turns faster as the shopper speaks, and
 * while the words are found a light runs round it. Drawn by WebGL straight from the mic's reading every frame, so a
 * voice never re-renders the page. With reduced motion it is drawn once and stands still; without WebGL the ring of
 * bars is shown instead.
 */
export function VoiceOrb({ phase, ear }: { phase: VoicePhase; ear: AnalyserNode | null }) {
  const reduce = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<Gl | null>(null);  const [failed, setFailed] = useState(false);
  const bins = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const state = useRef({ t: 0, last: 0, loud: 0, hear: 0, colourAt: -1 });

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const g = setUp(el);
    if (!g) {
      setFailed(true);
      return;
    }
    gl.current = g;
    // Not loseContext(): React mounts twice in development, and the second mount would get the same canvas's dead
    // context. The browser frees it with the canvas once the orb leaves the page.
    return () => {
      gl.current = null;
    };
  }, []);

  useAnimationFrame((now) => {
    const g = gl.current;
    const el = canvas.current;
    if (!g || !el) return;
    const s = state.current;
    // Size the drawing to the screen's pixels, at most twice, so the rim stays crisp on a phone.
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(el.clientWidth * dpr);
    const h = Math.round(el.clientHeight * dpr);
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
      g.gl.viewport(0, 0, w, h);
    }
    // The colours follow the theme and Mission Control's highlight; read twice a second, not every frame.
    if (s.colourAt < 0 || now - s.colourAt > 500) {
      s.colourAt = now;
      g.gl.uniform3fv(g.a, channels(getComputedStyle(el).color));
      g.gl.uniform3fv(g.b, channels(getComputedStyle(el.parentElement ?? el).color));
    }
    let want = 0;
    if (!reduce && ear && phase === "listening") {
      if (bins.current?.length !== ear.frequencyBinCount) bins.current = new Uint8Array(ear.frequencyBinCount);
      ear.getByteFrequencyData(bins.current);
      want = loudness(bins.current);
    }
    s.loud += (want - s.loud) * (want > s.loud ? RISE : FALL);
    s.hear += ((phase === "hearing" && !reduce ? 1 : 0) - s.hear) * 0.1;
    const dt = s.last ? Math.min(0.05, (now - s.last) / 1000) : 0;
    s.last = now;
    // It drifts while quiet and quickens with the voice; standing still with reduced motion.
    if (!reduce) s.t += dt * (0.7 + 2.2 * s.loud + 1.2 * s.hear);
    g.gl.uniform2f(g.res, w, h);
    g.gl.uniform1f(g.time, s.t);
    g.gl.uniform1f(g.loud, s.loud);
    g.gl.uniform1f(g.hear, s.hear);
    g.gl.clearColor(0, 0, 0, 0);
    g.gl.clear(g.gl.COLOR_BUFFER_BIT);
    g.gl.drawArrays(g.gl.TRIANGLES, 0, 3);
  });

  if (failed) return <VoiceRing phase={phase} ear={ear} />;
  return (
    <motion.canvas
      ref={canvas}
      aria-hidden
      // Wider than the 44px button, so the rim can swell and glow past its edge.
      className="pointer-events-none absolute -inset-2 size-[calc(100%+1rem)] text-highlight"
      initial={{ opacity: 0, scale: 0.7 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.7, transition: { duration: 0.16, ease: ease.out } }}
      transition={{ type: "spring", duration: 0.45, bounce: 0.25 }}
    />
  );
}
