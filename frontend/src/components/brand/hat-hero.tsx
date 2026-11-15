"use client";

import { m, LazyMotion, domAnimation, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";

import { HatSketch } from "@/components/brand/hat-sketch";
import { ease } from "@/lib/motion";
import { useAfterPaint } from "@/lib/use-after-paint";
import { cn } from "@/lib/utils";

// WebGL only runs in the browser, and only after the page has painted. Nothing shows while it loads: the drawing
// in front of it is the hat until the 3D hat has painted.
const HatScene = dynamic(() => import("./hat-scene").then((m) => m.HatScene), { ssr: false, loading: () => null });

/** Whether this browser can draw 3D at all. Asked once; the server and the first paint say yes. */
function canDraw3D(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}
let webgl: boolean | null = null;
const subscribe = () => () => {};
const read3D = () => (webgl ??= canDraw3D());
const server3D = () => true;

/**
 * The hero's 3D hat, loaded after the words so the headline is never waiting on it. While it loads, an ink drawing
 * of the hat draws itself in the same place and pose, fills, and then the 3D hat fades in over it as the line thins
 * away. With reduced motion or no 3D, the finished drawing is the hat.
 */
export function HatHero({ className }: { className?: string }) {
  const reduced = useReducedMotion() ?? false;
  const has3D = useSyncExternalStore(subscribe, read3D, server3D);
  const painted = useAfterPaint();
  const [hatReady, setHatReady] = useState(false);
  const [handedOver, setHandedOver] = useState(false);
  const drawingOnly = reduced || !has3D;

  return (
    <div className={cn("relative", className)}>
      {painted && !drawingOnly && (
        <LazyMotion features={domAnimation}>
          <m.div
            className="absolute -inset-x-[22%] -inset-y-[8%]"
            initial={{ opacity: 0 }}
            animate={{ opacity: hatReady ? 1 : 0 }}
            transition={{ duration: 0.7, ease }}
          >
            <HatScene still={reduced} className="size-full" onReady={() => setHatReady(true)} />
          </m.div>
        </LazyMotion>
      )}
      {!handedOver && (
        <div className="absolute -inset-x-[22%] -inset-y-[8%]">
          <HatSketch hatReady={hatReady} still={drawingOnly} onHandoff={() => setHandedOver(true)} className="size-full" />
        </div>
      )}
    </div>
  );
}
