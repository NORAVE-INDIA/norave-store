"use client";

import { useId } from "react";

/**
 * The tick box for emails about every new batch: on the account page and welcome, and beside Notify me for a signed in
 * shopper. Off unless the shopper ticks it.
 */
export function BatchEmailsBox({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint: string;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        name="batch_emails"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-5 shrink-0 accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      <label htmlFor={id} className="flex flex-col gap-1 text-base text-foreground">
        {label}
        <span className="text-sm text-pretty text-muted-foreground">{hint}</span>
      </label>
    </div>
  );
}
