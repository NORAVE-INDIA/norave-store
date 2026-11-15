"use client";

import { motion, useReducedMotion } from "motion/react";

import type { Batch } from "@/lib/api/batch";
import { formatDay } from "@/lib/format/date";
import { duration, ease } from "@/lib/motion";

const LABEL = "tracking-label text-[0.7rem] uppercase";

/** The line under the bar: how many more until the batch is made, or that it will be. */
function goAheadLine(b: Batch): string {
  return b.reserved >= b.go_ahead ? "Enough are reserved, so this batch will be made." : `Made once ${b.go_ahead} are reserved.`;
}

/** Why a Pre-order piece cannot be reserved now, in words. */
export function batchPause(b: Batch | null): string {
  if (!b) return "Reservations open soon.";
  if (b.state === "full") return `${b.label} is full. Every piece is reserved.`;
  return `Reservations for ${b.label} have closed.`;
}

/**
 * The batch of a Pre-order piece while it takes reservations: its name, how many of its pieces are reserved on a
 * thin bar with the go ahead mark, the last day of reservations and the day it is dispatched by.
 */
export function BatchBlock({ batch: b }: { batch: Batch }) {
  const still = useReducedMotion();
  const filled = Math.min(1, b.reserved / b.pieces);
  const mark = `${Math.min(100, (b.go_ahead / b.pieces) * 100)}%`;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className={`${LABEL} text-foreground`}>{b.label}</p>
        <p className={`${LABEL} tabular-nums text-muted-foreground`}>
          {b.reserved} of {b.pieces} reserved
        </p>
      </div>
      <div
        role="meter"
        aria-label={`${b.reserved} of ${b.pieces} pieces reserved. ${goAheadLine(b)}`}
        aria-valuemin={0}
        aria-valuemax={b.pieces}
        aria-valuenow={b.reserved}
        className="relative h-[3px] w-full rounded-full bg-muted"
      >
        <motion.div
          className="absolute inset-0 origin-left rounded-full bg-foreground"
          initial={{ scaleX: still ? filled : 0 }}
          animate={{ scaleX: filled }}
          transition={{ duration: still ? 0 : duration.slow, ease }}
        />
        <motion.span
          aria-hidden
          className="absolute -top-[3px] h-[9px] w-px bg-foreground"
          initial={false}
          animate={{ left: mark }}
          transition={{ duration: 0 }}
        />
      </div>
      <p className="text-sm text-muted-foreground">{goAheadLine(b)}</p>
      <dl className="grid grid-cols-2 gap-4 pt-1">
        <div className="flex flex-col gap-1">
          <dt className={`${LABEL} text-muted-foreground`}>Reservations close</dt>
          <dd className="text-sm text-foreground">{formatDay(b.closes_on)}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className={`${LABEL} text-muted-foreground`}>Dispatched by</dt>
          <dd className="text-sm text-foreground">
            {formatDay(b.dispatch_by)}
            {b.new_date ? <span className="ml-2 text-muted-foreground">New date</span> : null}
          </dd>
        </div>
      </dl>
    </div>
  );
}
