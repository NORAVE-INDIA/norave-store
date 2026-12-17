"use client";

import { motion, useAnimationFrame, useReducedMotion } from "motion/react";
import { useRef } from "react";

import { ease } from "@/v2/motion";

import type { VoicePhase } from "./voice";

/** The glow follows the voice at once going up and lets go slowly, as a meter's needle does. */
const RISE = 0.55;
const FALL = 0.12;

/**
 * How loud the voice is now, 0 to 1, from a frequency reading: the average of the bands speech sits in (up to about
 * 4 kHz), lifted so a normal voice fills the ring.
 */
export function loudness(bins: Uint8Array): number {
  const top = Math.max(2, Math.floor(bins.length * 0.18));
  let sum = 0;
  for (let i = 1; i < top; i++) sum += bins[i];
  return Math.min(1, (sum / (top - 1) / 255) * 2.2);
}

/**
 * The search field's edge glows with the voice while the mic listens (owner, 11 Dec 2026): a ring in the Siri orb's
 * colours turns round the bar, faster and brighter as the shopper speaks, with a soft glow of the same colours
 * behind it. Sits inside the field (which must be `relative` and round). Its look is in styles/siri-orb.css; each
 * frame only writes the angle and the strength, so a voice never re-renders the page. With reduced motion it stands.
 */
export function VoiceGlow({ phase, ear }: { phase: VoicePhase; ear: AnalyserNode | null }) {
  const reduce = useReducedMotion();
  const edge = useRef<HTMLSpanElement>(null);
  const bins = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const shown = useRef(0.4);
  const angle = useRef(0);
  useAnimationFrame((t, delta) => {
    if (reduce || !edge.current) return;
    let want = 0.35 + 0.15 * Math.sin(t / 500);
    if (ear && phase === "listening") {
      if (bins.current?.length !== ear.frequencyBinCount) bins.current = new Uint8Array(ear.frequencyBinCount);
      ear.getByteFrequencyData(bins.current);
      want = 0.25 + 0.75 * loudness(bins.current);
    }
    shown.current += (want - shown.current) * (want > shown.current ? RISE : FALL);
    // Degrees a second: an easy turn while quiet, quicker with the voice and while the words are found.
    // Kept slow, as the orb's turn is: the voice shows in the glow's strength, not in a racing ring.
    const speed = phase === "hearing" ? 90 : 40 + 70 * shown.current;
    angle.current = (angle.current + (Math.min(delta, 50) / 1000) * speed) % 360;
    edge.current.style.setProperty("--angle", `${angle.current}deg`);
    edge.current.style.setProperty("--glow", shown.current.toFixed(3));
  });
  return (
    <motion.span
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25, ease: ease.out }}
      className="pointer-events-none absolute -inset-px rounded-[inherit]"
    >
      <span ref={edge} className="siri-edge absolute inset-0 rounded-[inherit]">
        <span className="siri-edge-blur absolute inset-0 rounded-[inherit]">
          <span className="siri-edge-ring" />
        </span>
        <span className="siri-edge-ring" />
      </span>
    </motion.span>
  );
}
