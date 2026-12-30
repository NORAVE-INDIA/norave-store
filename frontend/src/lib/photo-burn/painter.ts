/**
 * The change itself: Morph Gallery by @kedhareswer (21st.dev, component 27258), its shader and its numbers as they are.
 * One WebGL canvas draws for every photo on the page and hands each frame to that photo's own canvas, as a browser
 * allows only a few. Photos arrive cropped to their frame, so the shader needs no sizes of its own.
 */
const VERT = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_position.x, -a_position.y) * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
uniform sampler2D u_from;
uniform sampler2D u_to;
uniform sampler2D u_sharp;
uniform float u_sharpness;
uniform float u_progress;
uniform float u_direction;
varying vec2 v_uv;
const float SCALE = 3.5;
const float EDGE = 0.15;
const float DRIFT = 0.5;

vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 a0 = x - floor(x + 0.5);
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
float fbm(vec2 v) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 5; i++) {
    value += amplitude * snoise(v);
    v *= 2.0;
    amplitude *= 0.5;
  }
  return value;
}
// The drift reads past the edge of a photo: reflected, so real picture stays there.
vec2 mirror(vec2 uv) { return 1.0 - abs(1.0 - mod(uv, 2.0)); }
vec4 next(vec2 uv) { return mix(texture2D(u_to, mirror(uv)), texture2D(u_sharp, mirror(uv)), u_sharpness); }

void main() {
  float adjusted = u_progress * (1.0 + 2.0 * EDGE) - EDGE;
  float noise = fbm(v_uv * SCALE + vec2(0.0, u_progress * u_direction)) * 0.5 + 0.5;
  // The new photo's bright parts cross first, so it burns through the old one.
  noise = smoothstep(0.0, 2.0, length(next(v_uv).rgb) + noise);
  float mixFactor = 1.0 - smoothstep(adjusted - EDGE, adjusted + EDGE, noise);
  vec2 fromUV = v_uv + vec2(0.0, noise * u_progress * DRIFT * u_direction);
  vec2 toUV = v_uv + vec2(0.0, noise * (1.0 - u_progress) * -0.5 * DRIFT * u_direction);
  gl_FragColor = mix(texture2D(u_from, mirror(fromUV)), next(toUV), mixFactor);
}`;

type Frame = {
  from: WebGLTexture;
  to: WebGLTexture;
  /** A better copy of the new photo, and how far it has come in over the first, 0 to 1. */
  sharp: WebGLTexture;
  sharpness: number;
  progress: number;
  /** 1 on to a later photo, -1 back to an earlier one: the photos drift the other way. */
  direction: 1 | -1;
};

export type Painter = {
  /** A photo to draw with, or null when the browser may not read it (it came from another address). */
  read: (photo: HTMLCanvasElement) => WebGLTexture | null;
  free: (texture: WebGLTexture) => void;
  /** Draws a frame over the whole canvas; false once the graphics card has gone away. */
  draw: (out: CanvasRenderingContext2D, frame: Frame) => boolean;
};

function make(): Painter | null {
  const sheet = document.createElement("canvas");
  // Drawn by the processor instead of a graphics card it would only stutter: there the photo fades.
  const gl = sheet.getContext("webgl", { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const at = (name: string) => gl.getUniformLocation(program, `u_${name}`);
  const [progress, direction, sharpness] = [at("progress"), at("direction"), at("sharpness")];
  ["from", "to", "sharp"].forEach((name, unit) => gl.uniform1i(at(name), unit));

  return {
    read(photo) {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
      } catch {
        gl.deleteTexture(texture);
        return null;
      }
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
      return texture;
    },
    free: (texture) => gl.deleteTexture(texture),
    draw(out, frame) {
      if (gl.isContextLost()) {
        shared = undefined;
        return false;
      }
      const { width: w, height: h } = out.canvas;
      // It only grows: making a canvas anew for every photo's size costs more than the drawing.
      if (sheet.width < w) sheet.width = w;
      if (sheet.height < h) sheet.height = h;
      gl.viewport(0, 0, w, h);
      [frame.from, frame.to, frame.sharp].forEach((texture, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      });
      gl.uniform1f(progress, frame.progress);
      gl.uniform1f(sharpness, frame.sharpness);
      // Photos lie here with their top first, the original's with their foot.
      gl.uniform1f(direction, -frame.direction);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      out.globalCompositeOperation = "copy";
      out.drawImage(sheet, 0, sheet.height - h, w, h, 0, 0, w, h);
      return true;
    },
  };
}

let shared: Painter | null | undefined;
/** The page's one painter, made at the first change. Null on a device without the graphics for it. */
export function painter(): Painter | null {
  shared ??= shared === null ? null : make();
  return shared;
}
