"use client";

import type { ProductVariant } from "@/lib/api/products";
import { cn } from "@/lib/utils";
import { ChoiceMark } from "@/components/shared/choice-mark";

export function variantLabel(v: ProductVariant): string {
  return v.colour ? `${v.size}, ${v.colour}` : v.size;
}

/** Whether there is anything to pick: more than one piece, or one with a size or colour (like One size). A lone piece with neither shows no buttons. */
export function hasChoice(variants: readonly ProductVariant[]): boolean {
  return variants.length > 1 || variants.some((v) => variantLabel(v).trim() !== "");
}

type Props = {
  variants: ProductVariant[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  label?: string;
  /** Notify me and Pre-order hold no stock, so every size can be picked. */
  ignoreStock?: boolean;
  /** A sold out size can be picked too, to ask to hear when it is back (G3); off, it is disabled (an exchange). */
  pickSoldOut?: boolean;
  /** The signed in shopper's own size for this kind (Phase 4): marked, never picked for them. */
  yourSize?: string;
};

/** Sizes as a radio group of buttons. Sold out sizes are struck through and still read aloud. */
export function SizePicker({ variants, selectedId, onSelect, label = "Size", ignoreStock = false, pickSoldOut = false, yourSize = "" }: Props) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2.5">
      {variants.map((v) => {
        const soldOut = !ignoreStock && v.stock === "sold_out";
        const selected = v.id === selectedId;
        const yours = yourSize !== "" && v.size === yourSize;
        return (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${variantLabel(v)}${yours ? ", your size" : ""}${soldOut ? ", sold out" : ""}`}
            disabled={soldOut && !pickSoldOut}
            onClick={() => onSelect(v.id)}
            className={cn(
              "relative inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 border px-4 text-sm transition-colors duration-(--duration-base) motion-reduce:transition-none",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              // The new store: round chips on the card ground, the chosen one in ink.
              "v2:min-w-14 v2:rounded-full v2:px-5 v2:transition-[color,background-color,border-color,scale] v2:active:scale-[0.97]",
              selected ? "border-foreground bg-foreground text-background" : "border-border-strong text-foreground hover:border-foreground v2:border-border v2:bg-card",
              soldOut && "line-through",
              soldOut && !selected && "text-muted-foreground",
              soldOut && !pickSoldOut && "cursor-not-allowed opacity-60 hover:border-border-strong",
            )}
          >
            <ChoiceMark on={selected} one />
            {v.colour ? `${v.size} ${v.colour}` : v.size}
            {/* Your size: the house diamond on the corner, the words for a screen reader are in the label. */}
            {yours ? <span aria-hidden className={cn("absolute -top-[3px] -right-[3px] size-1.5 rotate-45", selected ? "bg-background ring-1 ring-foreground" : "bg-ink")} /> : null}
          </button>
        );
      })}
    </div>
  );
}
