"use client";

import { useReducedMotion } from "motion/react";
import { useRef } from "react";

import { useColoursHeld } from "@/lib/side/hold-colours";
import { useNearView } from "@/lib/use-after-paint";

import { MovingColours, wantsCalm } from "./wall/moving-colours";

/** Her colours behind the glass of the door: a still picture from the server, moving once the door is near the screen. */
export function DoorColours() {
  const box = useRef<HTMLDivElement>(null);
  const near = useNearView(box, "20% 0px");
  const held = useColoursHeld();
  const reduce = useReducedMotion() ?? false;
  // The page's own wall says whether Mission Control lets them move. Near is only ever true in the browser.
  const moves = near && !held && !reduce && !wantsCalm() && document.querySelector('[data-wall="moving"]') !== null;
  return (
    <div ref={box} aria-hidden className="absolute inset-0 -z-10 bg-(image:--field-rest)">
      {moves ? <MovingColours still={false} /> : null}
    </div>
  );
}
