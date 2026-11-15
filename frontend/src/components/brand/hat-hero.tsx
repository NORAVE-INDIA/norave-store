"use client";

import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

import { HatSketch } from "@/components/brand/hat-sketch";
import { useAfterPaint } from "@/lib/use-after-paint";
import { cn } from "@/lib/utils";

// WebGL only runs in the browser, and only after the page has painted. Nothing shows while it loads: the hat then
// draws itself in ink from its own shape and fills with leather (see hat-scene.tsx).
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
 * The hero's 3D hat, loaded after the words so the headline is never waiting on it. It opens as an ink drawing of
 * itself that fills with leather. With reduced motion it is simply the hat, still; with no 3D at all, a finished
 * drawing of the hat stands in its place.
 */
export function HatHero({ className }: { className?: string }) {
  const still = useReducedMotion() ?? false;
  const has3D = useSyncExternalStore(subscribe, read3D, server3D);
  const painted = useAfterPaint();

  return (
    <div className={cn("relative", className)}>
      {painted && has3D ? <HatScene still={still} className="absolute -inset-x-[22%] -inset-y-[8%]" /> : null}
      {painted && !has3D ? (
        <div className="absolute -inset-x-[22%] -inset-y-[8%]">
          <HatSketch hatReady={false} still onHandoff={() => {}} className="size-full" />
        </div>
      ) : null}
    </div>
  );
}
