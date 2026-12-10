"use client";

import { motion, useAnimationFrame, useReducedMotion } from "motion/react";
import { useRef } from "react";

import { duration, ease } from "@/v2/motion";

import type { VoicePhase } from "./voice";

/** Ticks round the mic, like a dial; few enough to read as separate bars inside the 40px button. */
const BARS = 32;
/** In the button's 40 by 40 drawing: the ring starts just outside the mic and may reach the button's edge. */
const INNER = 13;
const OUTER = 19;
const TICKS = Array.from({ length: BARS }, (_, i) => (360 / BARS) * i);

/**
 * How tall each bar stands, 0 to 1, this frame. Listening with a microphone level (`bins`, a frequency reading), each
 * bar follows its own band of the voice, mirrored left and right so it reads as one voice; listening without one
 * (the browser's own listening gives no level), a slow breath; finding the words, a soft light going round.
 */
export function barHeight(i: number, t: number, phase: VoicePhase, bins: Uint8Array | null): number {
  if (phase === "hearing") {
    const behind = (((t / 900) * BARS - i) % BARS + BARS) % BARS;
    return 0.2 + 0.7 * Math.exp(-behind / 3);
  }
  if (bins) {
    const k = i < BARS / 2 ? i : BARS - 1 - i;
    // Speech sits in the lower part of the reading; the first bins are only hum.
    const bin = 2 + Math.floor((k * bins.length * 0.4) / (BARS / 2));
    return Math.min(1, (bins[bin] ?? 0) / 200);
  }
  return 0.35 + 0.2 * Math.sin(t / 380 + i * 0.55);
}

/**
 * The ring of bars round the mic while it listens (owner, 10 Dec 2026): it moves with the shopper's voice, and goes
 * round softly while the words are found. Drawn by writing each bar's size every frame, not by React, so a voice
 * never re-renders the page. With reduced motion the bars stand still.
 */
export function VoiceRing({ phase, ear }: { phase: VoicePhase; ear: AnalyserNode | null }) {
  const reduce = useReducedMotion();
  const bars = useRef<(SVGLineElement | null)[]>([]);
  const bins = useRef<Uint8Array<ArrayBuffer> | null>(null);
  useAnimationFrame((t) => {
    if (reduce) return;
    let reading: Uint8Array | null = null;
    if (ear && phase === "listening") {
      if (bins.current?.length !== ear.frequencyBinCount) bins.current = new Uint8Array(ear.frequencyBinCount);
      ear.getByteFrequencyData(bins.current);
      reading = bins.current;
    }
    for (let i = 0; i < BARS; i++) {
      const bar = bars.current[i];
      if (!bar) continue;
      const v = barHeight(i, t, phase, reading);
      bar.style.transform = `scaleY(${0.2 + 0.8 * v})`;
      bar.style.opacity = String(0.3 + 0.7 * v);
    }
  });
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 40 40"
      className="pointer-events-none absolute inset-0 size-full"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: duration.popover, ease: ease.out }}
    >
      {TICKS.map((deg, i) => (
        <g key={deg} transform={`rotate(${deg} 20 20)`}>
          <line
            ref={(el) => {
              bars.current[i] = el;
            }}
            x1="20"
            y1={20 - INNER}
            x2="20"
            y2={20 - OUTER}
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            // Grows outward from the ring's inner edge.
            className="origin-bottom opacity-60 [transform-box:fill-box]"
          />
        </g>
      ))}
    </motion.svg>
  );
}
