"use client";

import { ChoiceMark } from "@/components/shared/choice-mark";
import { FIELD_LABEL } from "@/components/shared/solid-button";
import { arrowsMoveFocus } from "@/lib/focus";
import { cn } from "@/lib/utils";

const CHIP =
  "inline-flex min-h-11 items-center justify-center gap-1.5 border px-4 text-sm transition-colors duration-(--duration-base) motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring v2:rounded-full v2:px-5 v2:transition-[color,background-color,border-color,scale] v2:active:scale-[0.97]";

/**
 * One optional answer as round chips under a spaced label (About you, How did it fit): one Tab stop for the group,
 * the arrows move and choose, and tapping the chosen chip again takes the answer back.
 */
export function ChoiceChips({ id, title, items, value, disabled, onPick }: { id: string; title: string; items: readonly { value: string; label: string }[]; value: string; disabled?: boolean; onPick: (v: string) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p id={id} className={FIELD_LABEL}>
        {title}
      </p>
      <div role="radiogroup" aria-labelledby={id} onKeyDown={(e) => arrowsMoveFocus(e, true)} className="flex flex-wrap gap-2">
        {items.map((it, i) => {
          const on = value === it.value;
          return (
            <button
              key={it.value}
              type="button"
              role="radio"
              aria-checked={on}
              // One Tab stop for the group: the chosen chip, or the first while none is; the arrows move inside.
              tabIndex={on || (!value && i === 0) ? 0 : -1}
              disabled={disabled}
              // Tapping the chosen chip again takes the answer back: every part stays optional.
              onClick={() => onPick(on ? "" : it.value)}
              className={cn(CHIP, on ? "border-foreground bg-foreground text-background" : "border-border-strong text-foreground hover:border-foreground v2:border-border v2:bg-card")}
            >
              <ChoiceMark on={on} one />
              {it.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
