import { Color, LessEqualDepth, ShaderMaterial } from "three";

/**
 * An ink line drawing of any shape: dark lines where the surface turns away from the eye (its outline and folds),
 * nothing elsewhere. Drawn over the real surfaces of the same shape, so it lines up with them exactly. A soft
 * edged sweep across the page reveals it from left to right, and `amount` lifts the ink away.
 */
export function makeInk(ink: string): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthFunc: LessEqualDepth,
    uniforms: {
      ink: { value: new Color(ink) },
      edge: { value: -2 },
      feather: { value: 0.35 },
      amount: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vX;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vX = world.x;
        vec4 view = viewMatrix * world;
        vView = normalize(-view.xyz);
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 ink;
      uniform float edge;
      uniform float feather;
      uniform float amount;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vX;
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        // A crisp contour of even width on screen where the surface turns edge on, whatever its size or slant.
        float width = max(fwidth(facing) * 2.6, 0.07);
        float line = 1.0 - smoothstep(width * 0.45, width, facing);
        float shown = 1.0 - smoothstep(edge - feather, edge + feather, vX);
        float a = line * shown * amount;
        if (a < 0.02) discard;
        gl_FragColor = vec4(ink, a);
      }
    `,
  });
}

/** Moves the sweep's edge (across the page, in scene units) and how much ink is left (1 drawn, 0 lifted). */
export function setInk(mat: ShaderMaterial, edge: number, amount: number) {
  mat.uniforms.edge.value = edge;
  mat.uniforms.amount.value = amount;
}
