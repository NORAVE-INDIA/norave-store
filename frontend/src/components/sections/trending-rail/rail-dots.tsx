"use client";

import { useScrub } from "@/lib/use-scrub";

import { railDot, type RailDress } from "./rail-head";

type Props = { names: string[]; current: number; onPick: (i: number) => void; dress: RailDress; className?: string };

/**
 * The dots under a rail, one per piece, the middle piece's drawn long in the highlight. A tap picks a dot, and a finger
 * held on the row and slid along it scrubs: the long dot follows from dot to dot and the rail turns with it, as brushing
 * along the rail does. Up and down still scroll the page.
 */
export function RailDots({ names, current, onPick, dress, className }: Props) {
  const scrub = useScrub<HTMLDivElement>(onPick);
  return (
    <div {...scrub} role="group" aria-label="Pieces" className={`flex cursor-grab touch-pan-y justify-center gap-1 select-none active:cursor-grabbing ${className ?? ""}`}>
      {names.map((name, i) => (
        // The press already picked it; a click without one (a screen reader) still does.
        <button key={i} type="button" tabIndex={-1} aria-label={name} aria-current={current === i} onClick={(e) => e.detail === 0 && onPick(i)} className="flex size-11 items-center justify-center">
          <span className={railDot(current === i, dress)} />
        </button>
      ))}
    </div>
  );
}
