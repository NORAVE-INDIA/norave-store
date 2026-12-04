"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { duration, ease } from "@/lib/motion";
import { useCanHover } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { FIGURES, type ShownPoint } from "./size-figures";

const LABEL = "tracking-label text-[0.7rem] uppercase";

type Props = {
  kind: string;
  points: ShownPoint[];
  active: string | null;
  onActive: (key: string | null) => void;
};

/**
 * How each measurement is taken, drawn like the lookbook: a quiet line figure with a dot on every measurement in the
 * chart. With a mouse, pointing at a dot draws a flipped Z line out to the measurement's name and its dashed line;
 * on a phone the dots are numbered, with a numbered list to tap underneath.
 */
export function SizeFigure({ kind, points, active, onActive }: Props) {
  const hover = useCanHover();
  const figure = FIGURES[kind];
  if (!figure || points.length === 0) return null;
  const on = points.find((p) => p.key === active) ?? null;
  return (
    <figure className="flex flex-col gap-4">
      <svg viewBox="-44 8 328 264" role="img" aria-label="Where each measurement is taken" className="mx-auto w-full max-w-[20rem] text-foreground">
        <path d={figure.outline} fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinejoin="round" className="opacity-80" />
        {figure.details ? <path d={figure.details} fill="none" stroke="currentColor" strokeWidth={0.75} className="opacity-40" /> : null}
        <AnimatePresence>{on ? <Guide key={on.key} point={on} named={hover} /> : null}</AnimatePresence>
        {points.map((p) => (
          <Dot key={p.key} point={p} numbered={!hover} active={p.key === active} onActive={onActive} />
        ))}
      </svg>
      {!hover ? (
        <ol className="flex flex-wrap justify-center gap-2">
          {points.map((p) => (
            <li key={p.key}>
              <button
                type="button"
                aria-pressed={p.key === active}
                onClick={() => onActive(p.key === active ? null : p.key)}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 border px-3 text-sm transition-colors duration-(--duration-base) motion-reduce:transition-none",
                  p.key === active ? "border-foreground bg-foreground text-background" : "border-border-strong text-foreground",
                )}
              >
                <span className="tabular-nums">{p.n}</span>
                <span className={LABEL}>{p.label}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </figure>
  );
}

type DotProps = { point: ShownPoint; numbered: boolean; active: boolean; onActive: (key: string | null) => void };

/** A measurement's dot: like a lookbook pin, ink with a light ring; numbered on a phone. Focus works like pointing. */
function Dot({ point, numbered, active, onActive }: DotProps) {
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={point.label}
      onPointerEnter={(e) => e.pointerType === "mouse" && onActive(point.key)}
      onPointerLeave={(e) => e.pointerType === "mouse" && onActive(null)}
      onFocus={() => onActive(point.key)}
      onBlur={() => onActive(null)}
      // Pointing, a tap (which may focus it first) and Enter or Space all light it; it goes out when focus leaves.
      onClick={() => onActive(point.key)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onActive(point.key);
      }}
      className="cursor-pointer outline-none [&:focus-visible>circle:last-of-type]:stroke-ring"
    >
      <circle cx={point.x} cy={point.y} r={14} fill="transparent" />
      {numbered ? (
        <>
          <circle cx={point.x} cy={point.y} r={8} className={cn(active ? "fill-foreground" : "fill-background", "stroke-foreground")} strokeWidth={1} />
          <text x={point.x} y={point.y + 3} textAnchor="middle" className={cn("text-[9px] tabular-nums", active ? "fill-background" : "fill-foreground")}>
            {point.n}
          </text>
        </>
      ) : (
        <circle
          cx={point.x}
          cy={point.y}
          r={active ? 5 : 4}
          className="fill-ink stroke-background transition-[r] duration-(--duration-base) motion-reduce:transition-none"
          strokeWidth={2}
        />
      )}
    </g>
  );
}

/** The active measurement: its dashed line, and with a mouse a flipped Z line out to its name. */
function Guide({ point, named }: { point: ShownPoint; named: boolean }) {
  const reduce = useReducedMotion();
  const side = point.x >= 120 ? 1 : -1;
  const end = point.x + 70 * side;
  const leader = `M${point.x} ${point.y} h${10 * side} l${12 * side} -16 h${48 * side}`;
  // The leader draws itself out from the dot; the dashed line fades in (drawing it would undo its dashes).
  const draw = reduce ? {} : { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, exit: { opacity: 0 } };
  const fade = reduce ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };
  const t = { duration: duration.base, ease };
  return (
    <g aria-hidden className="pointer-events-none">
      <motion.path d={point.guide} fill="none" stroke="currentColor" strokeWidth={1} strokeDasharray="3 3" {...fade} transition={t} />
      {named ? (
        <>
          <motion.path d={leader} fill="none" stroke="currentColor" strokeWidth={0.75} {...draw} transition={t} />
          <motion.text
            x={end}
            y={point.y - 20}
            textAnchor={side > 0 ? "end" : "start"}
            className={cn(LABEL, "fill-foreground text-[11px]")}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ ...t, delay: reduce ? 0 : duration.fast }}
          >
            {point.label}
          </motion.text>
        </>
      ) : null}
    </g>
  );
}
