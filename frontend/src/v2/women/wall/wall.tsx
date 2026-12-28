"use client";

import { useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { useColoursHeld } from "@/lib/side/hold-colours";
import { useSide } from "@/lib/side/side-store";
import { useAfterPageLoad } from "@/lib/use-after-paint";

import { GRAIN } from "./grain";
import { MovingColours, wantsCalm } from "./moving-colours";
import { WALL } from "./rest";

/** Where money and addresses are typed, nothing moves behind the words. */
const QUIET = /^\/(bag|checkout)(\/|$)/;

/**
 * The wall behind the women's side: blush and turquoise running into each other. The still picture is in the page from
 * the server and shows at once; the moving one starts over it once the page has loaded, on her side only. It holds still
 * when Mission Control or the shopper says so, on the bag and checkout, and for anyone who asks for less motion.
 */
export function Wall({ moving }: { moving: boolean }) {
  const path = usePathname() ?? "/";
  const side = useSide();
  const own = useColoursHeld();
  const reduce = useReducedMotion() ?? false;
  const ready = useAfterPageLoad();
  const still = !moving || own || reduce || QUIET.test(path);
  // Once drawn it stays, so holding it keeps the colours exactly where they stand.
  const [drawn, setDrawn] = useState(false);
  if (ready && side === "women" && !still && !drawn && !wantsCalm()) setDrawn(true);
  if (side !== "women" && drawn) setDrawn(false);
  return (
    <div aria-hidden data-wall={moving ? "moving" : "still"} className={WALL}>
      {drawn ? <MovingColours still={still} /> : null}
      <div className="absolute inset-0 opacity-[0.16] dark:opacity-[0.07]" style={{ backgroundImage: GRAIN }} /> {/* a picture made in code, which no class can hold */}
    </div>
  );
}
