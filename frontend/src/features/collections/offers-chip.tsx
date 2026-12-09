"use client";

import { Tag } from "lucide-react";

import { cn } from "@/lib/utils";

/** Only the pieces on sale, one tap from the row (the new store's Offers, as in the dock). The shop's and search's. */
export function OffersChip({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm outline-none transition-[color,background-color,border-color,scale] duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
        on ? "border-highlight-fill bg-highlight-fill text-on-highlight" : "border-border text-foreground [@media(hover:hover)]:hover:border-foreground",
      )}
    >
      <Tag aria-hidden className="size-4" strokeWidth={1.75} />
      Offers
    </button>
  );
}
