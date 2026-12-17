"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { V2_OUTLINE } from "@/components/shared/solid-button";
import { ButtonIcon } from "@/components/shared/button-icon";

/** Asks the server again without a full reload. */
export function RetryButton({ label = "Try again", onRetry }: { label?: string; onRetry?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(() => {
          onRetry?.();
          router.refresh();
        })
      }
      className={`tracking-label inline-flex min-h-12 items-center gap-2 border border-foreground px-8 text-xs uppercase text-foreground transition-[color,background-color,scale] duration-(--duration-base) hover:bg-foreground hover:text-background disabled:opacity-60 ${V2_OUTLINE}`}
    >
      <ButtonIcon label={pending ? "Trying again" : label} />
      {pending ? "Trying again" : label}
    </button>
  );
}
