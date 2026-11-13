"use client";

import { useLoader } from "@react-three/fiber";
import { Component, type ReactNode, useMemo } from "react";
import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { VB_W } from "./clothing-physics";

/**
 * A clothing rail piece as a real 3D model (S6g), from the one GLB file Mission Control checked. Any model, in any
 * size or units, is fitted inside the area under its hanger: centred on the hook, its top at the area's top. The
 * rail's turn and swing move the groups around it, so it turns for real instead of swapping pictures.
 */

export type ModelArea = { top: number; height: number };

export function ModelPiece({ url, u, area }: { url: string; u: number; area: ModelArea }) {
  const gltf = useLoader(GLTFLoader, url);
  const fit = useMemo(() => {
    // A clone, so the same model on the rail twice never shares a moved object.
    const object = gltf.scene.clone(true);
    object.updateMatrixWorld(true);
    const box = new Box3().setFromObject(object);
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    const scale = Math.min((VB_W * 0.92 * u) / Math.max(size.x, 1e-6), (area.height * u) / Math.max(size.y, 1e-6));
    return { object, scale, offset: [-centre.x, -box.max.y, -centre.z] as const };
  }, [gltf, u, area.height]);
  return (
    <group position={[0, -area.top * u, 0]} scale={fit.scale}>
      <group position={fit.offset}>
        <primitive object={fit.object} />
      </group>
    </group>
  );
}

/** Shows the fallback (the piece's pictures) when its model cannot be loaded, instead of losing the whole rail. */
export class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
