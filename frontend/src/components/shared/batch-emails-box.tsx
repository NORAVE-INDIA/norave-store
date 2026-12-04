"use client";

import { useId } from "react";

/**
 * The tick box for an email choice: new batches on the welcome and beside Notify me for a signed in shopper, and each
 * message choice in the account. Off unless the shopper ticks it.
 */
export function BatchEmailsBox({
  checked,
  onChange,
  label,
  hint,
  name = "batch_emails",
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint: string;
  name?: string;
  /** While its save is on the way: taps are ignored, and the box keeps the keyboard focus (a disabled box drops it). */
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        name={name}
        type="checkbox"
        checked={checked}
        aria-disabled={disabled || undefined}
        aria-busy={disabled || undefined}
        onChange={(e) => {
          if (!disabled) onChange(e.target.checked);
        }}
        className="mt-0.5 size-5 shrink-0 accent-foreground aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      <label htmlFor={id} className="flex flex-col gap-1 text-base text-foreground">
        {label}
        <span className="text-sm text-pretty text-muted-foreground">{hint}</span>
      </label>
    </div>
  );
}
