"use client";

import { motion, useAnimationFrame, useReducedMotion } from "motion/react";
import { useRef } from "react";

import { ease } from "@/v2/motion";

import type { VoicePhase } from "./voice";

/** Ticks round a circle, like a dial; few enough to read as separate bars inside the 40px button. */
const BARS = 36;
/** In the button's 40 by 40 drawing: the ring fills the button, where the mic was. */
const INNER = 8.5;
const OUTER = 19;
const TICKS = Array.from({ length: BARS }, (_, i) => (360 / BARS) * i);
/** A bar rises with the voice at once and falls back slowly, as a meter's needle does. */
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
 * How tall each bar wants to stand, 0 to 1, this frame. Listening with a reading (`bins`): its own band of the voice,
 * mirrored left and right so it reads as one voice, carried by how loud the voice is overall and stirred a little so
 * the ring stays alive; quiet, the bars rest low. Listening without a reading: a slow breath. Finding the words: a
 * soft light going round.
 */
export function barHeight(i: number, t: number, phase: VoicePhase, bins: Uint8Array | null): number {
  if (phase === "hearing") {
    const behind = ((((t / 700) * BARS - i) % BARS) + BARS) % BARS;
    return 0.15 + 0.75 * Math.exp(-behind / 4);
  }
  if (bins) {
    const loud = loudness(bins);
    const k = i < BARS / 2 ? i : BARS - 1 - i;
    const band = (bins[1 + Math.floor((k * bins.length * 0.18) / (BARS / 2))] ?? 0) / 255;
    const stir = 0.75 + 0.25 * Math.sin(t / 110 + i * 1.7);
    return Math.min(1, (0.45 * band + 0.75 * loud) * stir);
  }
  return 0.3 + 0.18 * Math.sin(t / 380 + i * 0.55);
}

/**
 * The ring of bars that takes the mic's place while it listens (owner, 10 Dec 2026): it moves with the shopper's voice,
 * turns slowly and swells as they speak up, and while the words are found a light goes round it. Drawn by writing
 * each bar's size every frame, not by React, so a voice never re-renders the page. With reduced motion it stands still.
 */
export function VoiceRing({ phase, ear }: { phase: VoicePhase; ear: AnalyserNode | null }) {
  const reduce = useReducedMotion();
  const whole = useRef<SVGGElement>(null);
  const bars = useRef<(SVGLineElement | null)[]>([]);
  const shown = useRef<number[]>(Array.from({ length: BARS }, () => 0.2));
  const bins = useRef<Uint8Array<ArrayBuffer> | null>(null);
  useAnimationFrame((t) => {
    if (reduce) return;
    let reading: Uint8Array | null = null;
    if (ear && phase === "listening") {
      if (bins.current?.length !== ear.frequencyBinCount) bins.current = new Uint8Array(ear.frequencyBinCount);
      ear.getByteFrequencyData(bins.current);
      reading = bins.current;
    }
    const loud = reading ? loudness(reading) : 0;
    // The ring turns slowly, faster while the words are found, and swells a touch with the voice.
    if (whole.current) whole.current.style.transform = `rotate(${(t / (phase === "hearing" ? 14 : 45)) % 360}deg) scale(${1 + 0.06 * loud})`;
    for (let i = 0; i < BARS; i++) {
      const bar = bars.current[i];
      if (!bar) continue;
      const want = barHeight(i, t, phase, reading);
      const was = shown.current[i];
      const v = was + (want - was) * (want > was ? RISE : FALL);
      shown.current[i] = v;
      bar.style.transform = `scaleY(${0.18 + 0.82 * v})`;
      bar.style.opacity = String(0.5 + 0.5 * v);
    }
  });
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 40 40"
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
      initial={{ opacity: 0, scale: 0.6, rotate: -45 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.16, ease: ease.out } }}
      transition={{ type: "spring", duration: 0.45, bounce: 0.25 }}
    >
      <g ref={whole} className="origin-center [transform-box:view-box]">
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
              strokeWidth="1.6"
              strokeLinecap="round"
              // Grows outward from the ring's inner edge.
              className="origin-bottom opacity-60 [transform-box:fill-box]"
            />
          </g>
        ))}
      </g>
    </motion.svg>
  );
}

/**
 * The search field's edge glows with the voice while the mic listens, the way a phone's assistant lights its edge.
 * Sits inside the field (which must be `relative` and round); the field's own border stays as it is.
 */
export function VoiceGlow({ phase, ear }: { phase: VoicePhase; ear: AnalyserNode | null }) {
  const reduce = useReducedMotion();
  const glow = useRef<HTMLSpanElement>(null);
  const bins = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const shown = useRef(0);
  useAnimationFrame((t) => {
    if (reduce || !glow.current) return;
    let want = 0.35 + 0.15 * Math.sin(t / 500);
    if (ear && phase === "listening") {
      if (bins.current?.length !== ear.frequencyBinCount) bins.current = new Uint8Array(ear.frequencyBinCount);
      ear.getByteFrequencyData(bins.current);
      want = 0.25 + 0.75 * loudness(bins.current);
    }
    shown.current += (want - shown.current) * (want > shown.current ? RISE : FALL);
    glow.current.style.opacity = String(shown.current);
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
      <span
        ref={glow}
        className="absolute inset-0 rounded-[inherit] opacity-40 shadow-[0_0_0_1px_var(--foreground),0_0_28px_2px_color-mix(in_oklab,var(--foreground)_35%,transparent)]"
      />
    </motion.span>
  );
}
