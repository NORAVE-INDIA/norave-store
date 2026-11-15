"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useAfterPaint } from "@/lib/use-after-paint";
import { cn } from "@/lib/utils";

// WebGL starts right after the first paint while the drawing sweeps on, so the hand over comes as early as it can.
const loadScene = () => import("./hat-scene").then((mod) => mod.HatScene);
const HatScene = dynamic(loadScene, { ssr: false, loading: () => null });

/** Whether this browser can draw the 3D hat (it needs WebGL 2). Asked once; the server and the first paint say yes. */
function canDraw3D(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}
let webgl: boolean | null = null;
const subscribe = () => () => {};
const read3D = () => (webgl ??= canDraw3D());
// The 3D hat's code starts downloading as soon as this script runs, but only where it can be drawn and moved.
if (typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && read3D()) {
  loadScene().catch(() => {});
}
const server3D = () => true;

/** The ink drawing of the hat, rendered from the 3D hat itself in the pose it holds while it is still a drawing. */
const INK = { src: "/brand/hat-ink.webp", width: 1248, height: 1338 } as const;
const SWEEP_S = 1.0;

/** The sliding window's soft right edge, so the drawing appears left to right with a feathered front. */
const SWEEP_EDGE = "linear-gradient(to right, #000 0%, #000 80%, transparent 100%)";
// Ease out: the stroke moves from its first frame, then settles as it reaches the brim.
const SWEEP_EASE = [0.22, 1, 0.36, 1] as const;

/**
 * The hero's 3D hat. The moment the page opens, an ink drawing of the hat sweeps on from left to right. It is a
 * picture of the 3D hat's own drawing, so when the 3D hat is ready it takes over showing exactly the same lines,
 * then its leather fills in and the ink lifts. With reduced motion it is simply the hat, still; without 3D the
 * drawing stays, still.
 */
export function HatHero({ className }: { className?: string }) {
  const reduced = useReducedMotion() ?? false;
  const has3D = useSyncExternalStore(subscribe, read3D, server3D);
  const painted = useAfterPaint();
  // The server cannot know about reduced motion, so the first paint always matches it; the choice applies after.
  const still = painted && reduced;
  const [loaded, setLoaded] = useState(false);
  const [swept, setSwept] = useState(false);
  const [ready, setReady] = useState(false);
  const begin = still || (swept && ready);
  const img = useRef<HTMLImageElement>(null);
  // The sweep waits for the drawing to be decoded, so it is seen from its first frame.
  useEffect(() => {
    const el = img.current;
    if (!el) return;
    // A drawing that fails to load still lets the 3D hat take over.
    const done = () => setLoaded(true);
    if (el.complete) void el.decode().then(done, done);
    else {
      el.addEventListener("load", done, { once: true });
      el.addEventListener("error", done, { once: true });
    }
  }, []);

  return (
    <div className={cn("relative", className)}>
      <LazyMotion features={domAnimation}>
        {/* With less motion the drawing only goes once the still 3D hat replaces it, and without 3D it stays. */}
        {!(still && has3D) ? (
          <m.div
            aria-hidden
            className="absolute -inset-x-[22%] -inset-y-[8%] overflow-hidden"
            initial={{ opacity: 1 }}
            animate={{ opacity: begin && has3D ? 0 : 1 }}
            transition={{ duration: 0.3 }}
          >
            {/* The drawing's own box, the shape of the picture, centred and as tall as the stage like the 3D hat. */}
            <div className="absolute top-0 left-1/2 h-full -translate-x-1/2" style={{ aspectRatio: `${INK.width} / ${INK.height}` }}>
              {/* The sweep moves only transforms (a window sliding right while the picture slides back), which the
                  browser runs on its own layer, so it stays smooth while the 3D hat loads alongside. */}
              <m.div
                className="absolute inset-y-0 left-0 w-[125%] overflow-hidden"
                style={{ maskImage: SWEEP_EDGE }}
                initial={{ x: "-100%" }}
                animate={{ x: loaded ? "0%" : "-100%" }}
                transition={{ duration: reduced ? 0 : SWEEP_S, ease: SWEEP_EASE }}
                onAnimationComplete={() => loaded && setSwept(true)}
              >
                <m.div className="absolute inset-y-0 left-0 w-[80%]" initial={{ x: "156.25%" }} animate={{ x: loaded ? "0%" : "156.25%" }} transition={{ duration: reduced ? 0 : SWEEP_S, ease: SWEEP_EASE }}>
                  <Image ref={img} src={INK.src} alt="" width={INK.width} height={INK.height} priority unoptimized className="size-full dark:invert" />
                </m.div>
              </m.div>
              {/* While the 3D hat finishes loading, a soft light travels along the ink, so the drawing never sits still. */}
              {swept && !begin && has3D && !reduced ? (
                <div className="absolute inset-0 overflow-hidden" style={{ maskImage: `url(${INK.src})`, maskSize: "100% 100%" }}>
                  <m.div
                    className="absolute inset-y-0 left-0 w-2/5 bg-linear-to-r from-transparent via-background/80 to-transparent"
                    initial={{ x: "-110%" }}
                    animate={{ x: "260%" }}
                    transition={{ duration: 1.4, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.15 }}
                  />
                </div>
              ) : null}
            </div>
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
