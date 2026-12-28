"use client";

import type { LucideIcon } from "lucide-react";
import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useId } from "react";

import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

type Props = {
  icon: LucideIcon;
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/** A line with its icon, its words and a small switch; the whole line is the button. */
export function SwitchRow({ icon: Icon, label, on, onChange, disabled, className }: Props) {
  const still = useReducedMotion();
  const id = useId();
  return (
    <LazyMotion features={domAnimation}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={cn(
          "flex min-h-11 items-center justify-between gap-4 text-left text-base focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:opacity-60",
          className,
        )}
      >
        <span id={id} className="flex items-center gap-2.5 text-foreground">
          <Icon aria-hidden strokeWidth={1.5} className="size-4" />
          {label}
        </span>
        <span
          aria-hidden
          className={cn(
            "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-(--duration-base) motion-reduce:transition-none",
            on ? "border-foreground bg-foreground" : "border-border-strong bg-transparent",
          )}
        >
          <m.span
            initial={false}
            animate={{ x: on ? 18 : 2 }}
            transition={{ duration: still ? 0 : duration.fast, ease }}
            className={cn("size-4 rounded-full", on ? "bg-background" : "bg-foreground")}
          />
        </span>
      </button>
    </LazyMotion>
  );
}
