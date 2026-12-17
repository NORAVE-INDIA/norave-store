"use client";

import { Slider } from "@base-ui/react/slider";
import { useState } from "react";

import { formatPrice } from "@/lib/format/price";

/** Each step of the slider, in rupees. */
const STEP = 100;

type Props = {
  /** The lowest and highest starting price in the list, in paise. */
  minPaise: number;
  maxPaise: number;
  /** The shopper's span in whole rupees, null for no bound. */
  minPrice: number | null;
  maxPrice: number | null;
  /** Called once a handle is let go; an end at the edge of the list is no bound. */
  onCommit: (minPrice: number | null, maxPrice: number | null) => void;
};

/** The ends of the slider in rupees, on whole steps around every price in the list. */
export function priceEnds(minPaise: number, maxPaise: number): [number, number] {
  const lo = Math.floor(minPaise / 100 / STEP) * STEP;
  return [lo, Math.max(lo + STEP, Math.ceil(maxPaise / 100 / STEP) * STEP)];
}

const rupees = (r: number) => formatPrice(r * 100);

/**
 * The price span as a slider with two handles (look after 21st.dev's Price Range Slider, built on Base UI's). The page
 * changes only when a handle is let go, so dragging never sends a request per step. The parent keys it on the span in
 * the address, so a Clear all or a Back puts the handles where the address says.
 */
export function PriceRange({ minPaise, maxPaise, minPrice, maxPrice, onCommit }: Props) {
  const [lo, hi] = priceEnds(minPaise, maxPaise);
  const clamp = (v: number) => Math.min(hi, Math.max(lo, v));
  const [value, setValue] = useState<number[]>([clamp(minPrice ?? lo), clamp(maxPrice ?? hi)]);
  return (
    <div className="flex flex-col gap-2">
      <p aria-hidden className="text-sm text-foreground tabular-nums">
        {rupees(value[0])} to {rupees(value[1])}
      </p>
      <Slider.Root
        value={value}
        min={lo}
        max={hi}
        step={STEP}
        // An eighth of the slider apart at least, so the handles never sit on each other in the narrow computer column.
        minStepsBetweenValues={Math.max(1, Math.ceil((hi - lo) / STEP / 8))}
        thumbAlignment="edge"
        onValueChange={(v) => setValue([...(v as number[])])}
        onValueCommitted={(v) => {
          const [a, b] = v as number[];
          const next: [number | null, number | null] = [a <= lo ? null : a, b >= hi ? null : b];
          // A tap that leaves both handles where they were changes nothing.
          if (next[0] !== minPrice || next[1] !== maxPrice) onCommit(...next);
        }}
      >
        <Slider.Control className="flex h-11 w-full touch-none items-center select-none">
          <Slider.Track className="h-1 w-full rounded-full bg-border">
            <Slider.Indicator className="rounded-full bg-foreground" />
            {[0, 1].map((i) => (
              <Slider.Thumb
                key={i}
                index={i}
                getAriaLabel={() => (i === 0 ? "Lowest price" : "Highest price")}
                getAriaValueText={(_, v) => rupees(v)}
                // The wider unseen ring lets a finger find the handle.
                className="size-5 rounded-full border-2 border-foreground bg-background outline-none transition-[scale] duration-(--duration-fast) after:absolute after:-inset-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background data-[dragging]:scale-110 motion-reduce:transition-none"
              />
            ))}
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
      <div aria-hidden className="flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{rupees(lo)}</span>
        <span>{rupees(hi)}</span>
      </div>
    </div>
  );
}
