"use client";

import { useSyncExternalStore } from "react";

/** Whether this browser can draw the 3D pieces (they need WebGL 2). Asked once and remembered. */
let answer: boolean | null = null;
export function canDraw3D(): boolean {
  if (answer !== null) return answer;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    answer = Boolean(gl);
  } catch {
    answer = false;
  }
  return answer;
}

const subscribe = () => () => {};
const server = () => true;

/** The same answer as a hook. The server and the first paint say yes, so the page they send matches. */
export function useCanDraw3D(): boolean {
  return useSyncExternalStore(subscribe, canDraw3D, server);
}
