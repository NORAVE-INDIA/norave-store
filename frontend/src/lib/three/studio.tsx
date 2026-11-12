"use client";

import { useLoader, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { PMREMGenerator, RepeatWrapping, type Texture, TextureLoader } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** Shared pieces of the 3D still lifes (the hero hat and the trending rail): light, leather and canvas type. */

/** The family the display token resolves to, as a real name the canvas can use. */
export function displayFontFamily(): string {
  const probe = document.createElement("span");
  probe.style.fontFamily = "var(--font-display)";
  document.body.appendChild(probe);
  const family = getComputedStyle(probe).fontFamily;
  probe.remove();
  return family || "serif";
}

/** Soft studio light from every side, built in memory, so felt, leather and metal shade like a real still life. */
export function Studio() {
  const gl = useThree((s) => s.gl);
  const env = useMemo(() => {
    const pmrem = new PMREMGenerator(gl);
    const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    return texture;
  }, [gl]);
  useEffect(() => () => env.dispose(), [env]);
  return <primitive attach="environment" object={env} />;
}

// Real pebbled leather, scanned (Poly Haven, CC0, see public/textures/leather/LICENCE.txt): relief only, the colour is the theme's.
const LEATHER = ["/textures/leather/nor_gl.jpg", "/textures/leather/rough.jpg", "/textures/leather/ao.jpg"];

/** The scanned leather maps, tiled the given number of times across a surface. */
export function useLeather(repeatU: number, repeatV: number) {
  const [normal, rough, ao] = useLoader(TextureLoader, LEATHER);
  const maps = useMemo(() => {
    const prep = (t: Texture) => {
      const c = t.clone();
      c.wrapS = c.wrapT = RepeatWrapping;
      c.repeat.set(repeatU, repeatV);
      c.anisotropy = 8;
      c.needsUpdate = true;
      return c;
    };
    return { normalMap: prep(normal), roughnessMap: prep(rough), aoMap: prep(ao) };
  }, [normal, rough, ao, repeatU, repeatV]);
  useEffect(() => () => Object.values(maps).forEach((t) => t.dispose()), [maps]);
  return maps;
}
