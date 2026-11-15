"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";

import { useAfterPaint } from "@/lib/use-after-paint";
import { cn } from "@/lib/utils";

// The 3D hat's code starts downloading as soon as this script runs, not after the page has painted, so the drawing
// below is handed over sooner. WebGL itself only starts after the first paint.
const loadScene = () => import("./hat-scene").then((mod) => mod.HatScene);
if (typeof window !== "undefined") void loadScene();
const HatScene = dynamic(loadScene, { ssr: false, loading: () => null });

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

/** The ink drawing of the hat, rendered from the 3D hat itself in the pose it holds while it is still a drawing. */
const INK = { src: "/brand/hat-ink.webp", width: 1248, height: 1338 } as const;
const SWEEP_S = 1.1;

/** A soft edged mask that slides from right to left, so the drawing appears left to right with a feathered edge. */
const SWEEP_MASK = "linear-gradient(to right, #000 0%, #000 40%, transparent 60%, transparent 100%)";

/**
 * The hero's 3D hat. The moment the page opens, an ink drawing of the hat sweeps on from left to right. It is a
 * picture of the 3D hat's own drawing, so when the 3D hat is ready it takes over showing exactly the same lines,
 * then its leather fills in and the ink lifts. With reduced motion it is simply the hat, still; without 3D the
 * drawing stays.
 */
export function HatHero({ className }: { className?: string }) {
  const still = useReducedMotion() ?? false;
  const has3D = useSyncExternalStore(subscribe, read3D, server3D);
  const painted = useAfterPaint();
  const [swept, setSwept] = useState(false);
  const [ready, setReady] = useState(false);
  const begin = still || (swept && ready);

  return (
    <div className={cn("relative", className)}>
      <LazyMotion features={domAnimation}>
        {!still ? (
          <m.div
            aria-hidden
            className="absolute -inset-x-[22%] -inset-y-[8%] overflow-hidden"
            initial={{ opacity: 1 }}
            animate={{ opacity: begin && has3D ? 0 : 1 }}
            transition={{ duration: 0.3 }}
          >
            <m.img
              src={INK.src}
              alt=""
              width={INK.width}
              height={INK.height}
              fetchPriority="high"
              decoding="async"
              className="absolute top-0 left-1/2 h-full w-auto max-w-none -translate-x-1/2 dark:invert"
              style={{ maskImage: SWEEP_MASK, maskSize: "300% 100%", maskRepeat: "no-repeat" }}
              initial={{ maskPosition: "100% 0%" }}
              animate={{ maskPosition: "0% 0%" }}
              transition={{ duration: SWEEP_S, ease: [0.65, 0, 0.35, 1] }}
              onAnimationComplete={() => setSwept(true)}
            />
          </m.div>
        ) : null}
        {painted && has3D ? (
          <m.div className="absolute -inset-x-[22%] -inset-y-[8%]" initial={{ opacity: still ? 1 : 0 }} animate={{ opacity: begin ? 1 : 0 }} transition={{ duration: 0.3 }}>
            <HatScene still={still} begin={begin} onReady={() => setReady(true)} className="size-full" />
          </m.div>
        ) : null}
      </LazyMotion>
    </div>
  );
}
