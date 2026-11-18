"use client";

import type { ProductVariant } from "@/lib/api/products";
import { cn } from "@/lib/utils";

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
};

/** Sizes as a radio group of buttons. Sold out sizes are disabled, struck through, and still read aloud. */
export function SizePicker({ variants, selectedId, onSelect, label = "Size", ignoreStock = false }: Props) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2.5">
      {variants.map((v) => {
        const soldOut = !ignoreStock && v.stock === "sold_out";
        const selected = v.id === selectedId;
        return (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={soldOut ? `${variantLabel(v)}, sold out` : variantLabel(v)}
            disabled={soldOut}
            onClick={() => onSelect(v.id)}
            className={cn(
              "min-h-11 min-w-11 border px-4 text-sm transition-colors duration-(--duration-base) motion-reduce:transition-none",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              selected ? "border-foreground bg-foreground text-background" : "border-border-strong text-foreground hover:border-foreground",
              soldOut && "cursor-not-allowed text-muted-foreground line-through opacity-60 hover:border-border-strong",
            )}
          >
            {v.colour ? `${v.size} ${v.colour}` : v.size}
          </button>
        );
      })}
    </div>
  );
}
