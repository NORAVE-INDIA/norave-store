"use client";

import { m, LazyMotion, domAnimation } from "motion/react";
import { useEffect, useState } from "react";

import { HAT_SKETCH, SKETCH_H, SKETCH_W, type SketchStroke } from "@/lib/three/hat-sketch-paths";
import { ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The drawing's life: lines draw on, the shapes fill, it waits for the 3D hat, then hands over to it. */
export type SketchPhase = "draw" | "fill" | "snap" | "held" | "handoff";

type Props = {
  /** The 3D hat has painted its first frame. */
  hatReady: boolean;
  /** Reduced motion: the finished drawing at once, as the held hat. */
  still: boolean;
  /** Called when the drawing is done and the 3D hat should take its place. */
  onHandoff: () => void;
  /** Called once the drawing is whole (drawn and filled), so the 3D hat may settle in over it. */
  onWhole?: () => void;
  className?: string;
};

/** Fill per part, from the theme: felt for the crown and brim, the band tone for the band, grey for the buckle. */
const FILL: Record<SketchStroke["part"], string> = {
  brim: "fill-(--hat-felt)",
  crown: "fill-(--hat-felt)",
  binding: "fill-(--hat-band)",
  band: "fill-(--hat-band)",
  buckle: "fill-(--brand-grey)",
};

const DRAW_S = 0.95;
const STAGGER_S = 0.2;
const FILL_S = 0.7;
const SNAP_S = 0.45;
const FILLED = 1;

/**
 * A single fine ink line drawing of the hat, standing where the 3D hat will stand, in the pose the 3D hat first
 * shows. It is not a loading mark: it draws itself stroke by stroke, fills toward the hat's tone, and then the
 * 3D hat fades in exactly over it while the line thins away. If the 3D hat is early, the drawing finishes in under
 * a second first. With reduced motion, or no 3D at all, the finished drawing stays as the hat.
 */
export function HatSketch({ hatReady, still, onHandoff, onWhole, className }: Props) {
  const sketch = still ? HAT_SKETCH.still : HAT_SKETCH.first;
  const [phase, setPhase] = useState<SketchPhase>("draw");
  // Where the drawing stands, never stale: a reduced motion visitor starts at the end.
  const here: SketchPhase = still ? (hatReady && phase === "handoff" ? "handoff" : "held") : phase;
  const early = hatReady && (here === "draw" || here === "fill") ? "snap" : here;
  const last = sketch.strokes.length - 1;

  const go = (next: SketchPhase) => setPhase(next);
  const finishedFill = () => {
    if (here === "fill") go("held");
    if (early === "snap") go("held");
  };

  // The drawing hands over once it is whole and the 3D hat has painted. Reduced motion never hands over.
  const handingOver = !still && hatReady && (here === "held" || here === "handoff");

  // Tell the hero once the drawing is whole: the 3D hat settles in on top, then this drawing fades under it.
  const whole = !still && (here === "held" || here === "handoff");
  useEffect(() => {
    if (whole) onWhole?.();
  }, [whole, onWhole]);

  return (
    <LazyMotion features={domAnimation}>
      <m.svg
        aria-hidden
        viewBox={`0 0 ${SKETCH_W} ${SKETCH_H}`}
        preserveAspectRatio="xMidYMid meet"
        data-phase={handingOver ? "handoff" : early}
        className={cn("pointer-events-none overflow-visible", className)}
        initial={false}
        animate={{ opacity: handingOver ? 0 : 1 }}
        transition={handingOver ? { duration: 0.45, ease, delay: 0.75 } : { duration: 0 }}
        onAnimationComplete={() => handingOver && onHandoff()}
      >
        {sketch.strokes.map((s, i) => {
          const snapping = early === "snap";
          const drawn = still || early !== "draw";
          const filled = still || early === "held" || early === "snap" || early === "handoff" || here === "fill";
          return (
            <m.path
              key={s.part}
              d={s.d}
              fillRule="evenodd"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              pathLength={1}
              className={cn("stroke-ink", FILL[s.part])}
              initial={{ pathLength: still ? 1 : 0, fillOpacity: still ? FILLED : 0, strokeWidth: 1.25 }}
              animate={{ pathLength: drawn || here !== "draw" ? 1 : 1, fillOpacity: filled ? FILLED : 0, strokeWidth: handingOver ? 0.25 : 1.25 }}
              transition={{
                pathLength: still ? { duration: 0 } : snapping ? { duration: SNAP_S, ease } : { duration: DRAW_S, ease, delay: i * STAGGER_S },
                fillOpacity: still ? { duration: 0 } : snapping ? { duration: SNAP_S, ease } : { duration: FILL_S, ease, delay: here === "draw" ? 99 : 0 },
                strokeWidth: { duration: 0.7, ease },
              }}
              onAnimationComplete={i === last ? () => {
                if (here === "draw" && !still) go("fill");
                else finishedFill();
              } : undefined}
            />
          );
        })}
      </m.svg>
    </LazyMotion>
  );
}
