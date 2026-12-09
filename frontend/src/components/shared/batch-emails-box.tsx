"use client";

import { useId } from "react";

/**
 * The tick box for an email choice: new batches on the welcome and beside Notify me for a signed in shopper, and each
 * message choice in the account. Off unless the shopper ticks it. On v2 it shows as a switch at the end of the row
 * (owner, 8 Dec 2026: the plain box looked unfinished); underneath it stays the same checkbox.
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
    <div className="flex items-start gap-3 v2:justify-between v2:gap-6">
      <span className="group relative mt-0.5 flex shrink-0 v2:order-last v2:mt-0">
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
          className="peer size-5 shrink-0 accent-foreground aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring v2:absolute v2:inset-0 v2:size-full v2:cursor-pointer v2:opacity-0"
        />
        <span
          aria-hidden
          className="pointer-events-none relative hidden h-7 w-12 rounded-full ring-1 ring-border-strong ring-inset transition-[background-color,box-shadow] duration-(--duration-base) ease-(--ease-soft) peer-checked:bg-foreground peer-checked:ring-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring peer-aria-disabled:opacity-60 motion-reduce:transition-none v2:block"
        >
          <span className="absolute top-0.5 left-0.5 size-6 rounded-full bg-muted-foreground transition-[translate,background-color] duration-(--duration-base) ease-(--ease-soft) group-has-checked:translate-x-5 group-has-checked:bg-background motion-reduce:transition-none" />
        </span>
      </span>
      <label htmlFor={id} className="flex flex-col gap-1 text-base text-foreground">
        {label}
        <span className="text-sm text-pretty text-muted-foreground">{hint}</span>
      </label>
    </div>
  );
}
