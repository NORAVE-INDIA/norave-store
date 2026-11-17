/**
 * The loupe's upscaler: draws a magnified part of a photo on the graphics card, sharper than the browser's own
 * stretching. Each screen pixel reads the photo with a Catmull-Rom bicubic filter (nine taps), then contrast adaptive
 * sharpening (the method of AMD's CAS) lifts the fine leather detail where the picture is soft, and leaves edges that
 * already have contrast alone, so nothing gets a halo.
 */

const VERTEX = `#version 300 es
void main() {
  // One triangle that covers the whole canvas.
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexSize;  // the photo, in its own pixels
uniform vec2 uCenter;   // the photo pixel under the loupe's centre
uniform float uStep;    // photo pixels per canvas pixel
uniform vec2 uCanvas;   // canvas size in pixels
uniform vec4 uBox;      // the part of the photo shown on the page: min x, min y, max x, max y
uniform float uSharp;   // 0 to 1
out vec4 outColor;

vec4 bicubic(vec2 p) {
  vec2 c = floor(p - 0.5) + 0.5;
  vec2 f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) / uTexSize;
  vec2 t3 = (c + 2.0) / uTexSize;
  vec2 t12 = (c + w2 / w12) / uTexSize;
  vec4 r = texture(uTex, vec2(t0.x, t0.y)) * w0.x * w0.y;
  r += texture(uTex, vec2(t12.x, t0.y)) * w12.x * w0.y;
  r += texture(uTex, vec2(t3.x, t0.y)) * w3.x * w0.y;
  r += texture(uTex, vec2(t0.x, t12.y)) * w0.x * w12.y;
  r += texture(uTex, vec2(t12.x, t12.y)) * w12.x * w12.y;
  r += texture(uTex, vec2(t3.x, t12.y)) * w3.x * w12.y;
  r += texture(uTex, vec2(t0.x, t3.y)) * w0.x * w3.y;
  r += texture(uTex, vec2(t12.x, t3.y)) * w12.x * w3.y;
  r += texture(uTex, vec2(t3.x, t3.y)) * w3.x * w3.y;
  return r;
}

void main() {
  vec2 d = vec2(gl_FragCoord.x - uCanvas.x * 0.5, (uCanvas.y - gl_FragCoord.y) - uCanvas.y * 0.5);
  vec2 p = uCenter + d * uStep;
  if (p.x < uBox.x || p.y < uBox.y || p.x > uBox.z || p.y > uBox.w) {
    outColor = vec4(0.0);
    return;
  }
  float s = max(uStep, 0.6);
  // The photo is read with its see-through parts premultiplied, so soft edges stay clean.
  vec4 e4 = bicubic(p);
  vec3 e = e4.rgb;
  vec3 b = bicubic(p + vec2(0.0, -s)).rgb;
  vec3 dl = bicubic(p + vec2(-s, 0.0)).rgb;
  vec3 fr = bicubic(p + vec2(s, 0.0)).rgb;
  vec3 h = bicubic(p + vec2(0.0, s)).rgb;
  vec3 mn = min(min(min(b, dl), min(fr, h)), e);
  vec3 mx = max(max(max(b, dl), max(fr, h)), e);
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
  vec3 w = amp * (-1.0 / mix(8.0, 5.0, uSharp));
  vec3 col = (e + (b + dl + fr + h) * w) / (1.0 + 4.0 * w);
  float a = clamp(e4.a, 0.0, 1.0);
  outColor = vec4(clamp(col, 0.0, a), a);
}`;

/** Where to look and how close, worked out from the photo box on the page. */
export type LoupeView = {
  /** The point under the finger, 0 to 1 across and down the box. */
  x: number;
  y: number;
  /** The box on the page, in CSS pixels. */
  w: number;
  h: number;
  zoom: number;
};

/**
 * The numbers the shader needs for a photo of natural size nw x nh shown with object-cover (centred) in the box: the
 * photo pixel at the loupe's centre, photo pixels per canvas pixel, and the part of the photo the box shows.
 */
export function loupeFrame(v: LoupeView, nw: number, nh: number, dpr: number) {
  const s = Math.max(v.w / nw, v.h / nh); // CSS pixels per photo pixel
  const ox = (v.w - nw * s) / 2;
  const oy = (v.h - nh * s) / 2;
  return {
    center: [(v.x * v.w - ox) / s, (v.y * v.h - oy) / s] as const,
    step: 1 / (s * v.zoom * dpr),
    box: [-ox / s, -oy / s, (v.w - ox) / s, (v.h - oy) / s] as const,
  };
}

/**
 * How close the loupe goes: up to `max`, but never so close that one photo pixel is stretched over more than about
 * two screen pixels, past which no sharpening can hide that the detail is not in the photo.
 */
export function loupeZoom(boxW: number, boxH: number, nw: number, nh: number, dpr: number, max: number): number {
  const s = Math.max(boxW / nw, boxH / nh);
  return Math.min(max, Math.max(1.5, 1.9 / (s * dpr)));
}

export type Upscaler = {
  draw: (v: LoupeView, dpr: number) => void;
  dispose: () => void;
};

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
}

/** Sets up the upscaler on a canvas with an already loaded photo. Null where the graphics card cannot do it. */
export function createUpscaler(canvas: HTMLCanvasElement, img: HTMLImageElement): Upscaler | null {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  const lose = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return (lose(), null);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return (lose(), null);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // Premultiplied, so a photo with see-through parts shows the loupe's own background there, as on the page.
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  try {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  } catch {
    return (lose(), null); // a photo from another address that may not be read
  }
  if (gl.getError() !== gl.NO_ERROR) return (lose(), null);

  const u = (name: string) => gl.getUniformLocation(prog, name);
  const loc = { tex: u("uTex"), size: u("uTexSize"), center: u("uCenter"), step: u("uStep"), canvas: u("uCanvas"), box: u("uBox"), sharp: u("uSharp") };
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;

  return {
    draw(v, dpr) {
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const f = loupeFrame(v, nw, nh, dpr);
      gl.viewport(0, 0, w, h);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc.tex, 0);
      gl.uniform2f(loc.size, nw, nh);
      gl.uniform2f(loc.center, f.center[0], f.center[1]);
      gl.uniform1f(loc.step, f.step);
      gl.uniform2f(loc.canvas, w, h);
      gl.uniform4f(loc.box, f.box[0], f.box[1], f.box[2], f.box[3]);
      gl.uniform1f(loc.sharp, 0.8);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(tex);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      lose();
    },
  };
}
