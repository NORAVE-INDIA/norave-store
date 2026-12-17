"use client";

import { motion, useAnimationFrame, useReducedMotion } from "motion/react";
import { useRef } from "react";

import SiriOrb from "@/components/ui/siri-orb";
import { ease } from "@/v2/motion";

import type { VoicePhase } from "./voice";
import { loudness } from "./voice-ring";

/** The voice is followed at once going up and let go slowly, as a meter's needle is. */
const RISE = 0.5;
const FALL = 0.08;

/**
 * The Siri orb in the mic's place while it listens (owner, 11 Dec 2026), moving like a HomePod mini's light: it turns
 * slowly while quiet, and as the shopper speaks it grows, louder for larger, turning only a little quicker; while the
 * words are found it keeps an easy turn. Read from the mic every frame and written straight to the orb, so a voice never
 * re-renders the page. With reduced motion it stands still.
 */
export function VoiceOrb({ phase, ear, layoutId }: { phase: VoicePhase; ear: AnalyserNode | null; layoutId?: string }) {
  const reduce = useReducedMotion();
  const grow = useRef<HTMLSpanElement>(null);
  const pace = useRef(1);
  const loud = useRef(0);
  const bins = useRef<Uint8Array<ArrayBuffer> | null>(null);

  useAnimationFrame(() => {
    if (reduce || !grow.current) return;
    let want = 0;
    if (ear && phase === "listening") {
      if (bins.current?.length !== ear.frequencyBinCount) bins.current = new Uint8Array(ear.frequencyBinCount);
      ear.getByteFrequencyData(bins.current);
      want = loudness(bins.current);
    }
    loud.current += (want - loud.current) * (want > loud.current ? RISE : FALL);
    // The voice shows in the size; the turn stays slow, so the orb never spins like a wheel (owner, 17 Dec 2026).
    pace.current = phase === "hearing" ? 2 : 1 + 1.5 * loud.current;
    grow.current.style.transform = `scale(${0.82 + 0.4 * loud.current})`;
  });

  return (
    <motion.span
      aria-hidden
      // Shares its name with the mic, so Motion carries the mic into the orb and back again.
      layoutId={layoutId}
      className="pointer-events-none absolute inset-0 grid place-items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.16, ease: ease.out } }}
      transition={{ type: "spring", duration: 0.5, bounce: 0.2 }}
    >
      <span ref={grow} className="grid scale-[0.82] place-items-center">
        <SiriOrb size="40px" animationDuration={8} pace={pace} />
      </span>
    </motion.span>
  );
}
