"use client";

import { Star } from "lucide-react";
import { useId } from "react";

import { cn } from "@/lib/utils";

/** What each star count means, read out with it and shown under the picker (Phase 8). */
export const STAR_WORDS = ["Poor", "Fair", "Good", "Very good", "Excellent"] as const;

/** The stars in words, for screen readers and the review list: "4 out of 5 stars". */
export function starsWords(n: number): string {
  return `${n} out of 5 ${n === 1 ? "star" : "stars"}`;
}

/** A review's stars as a quiet row of five, the count said in words for screen readers. */
export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span role="img" aria-label={starsWords(value)} className={cn("inline-flex items-center gap-0.5 text-ink", className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden strokeWidth={1.25} className={cn("size-3.5", n <= value ? "fill-current" : "opacity-40")} />
      ))}
    </span>
  );
}

/**
 * Choosing stars for a review: five buttons in a group, each named with its meaning ("4 stars, very good"); the
 * chosen meaning is shown under them. Arrow keys work as the browser gives radio buttons.
 */
export function StarPicker({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  const name = useId();
  return (
    <div className="flex flex-col gap-1">
      <div role="radiogroup" aria-label="Your stars" className="flex items-center">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={cn("flex size-11 cursor-pointer items-center justify-center has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring", disabled && "pointer-events-none opacity-50")}>
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              disabled={disabled}
              onChange={() => onChange(n)}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}, ${STAR_WORDS[n - 1].toLowerCase()}`}
              className="sr-only"
            />
            <Star aria-hidden strokeWidth={1.25} className={cn("size-7 text-ink transition-[fill] duration-(--duration-base) motion-reduce:transition-none", n <= value && "fill-current")} />
          </label>
        ))}
      </div>
      <p aria-hidden className="min-h-5 text-sm text-muted-foreground">
        {value > 0 ? STAR_WORDS[value - 1] : "Choose from one to five stars"}
      </p>
    </div>
  );
}
