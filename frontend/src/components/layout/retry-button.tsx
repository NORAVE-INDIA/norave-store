"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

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
      className="tracking-label inline-flex min-h-12 items-center border border-foreground px-8 text-xs uppercase text-foreground transition-colors duration-(--duration-base) hover:bg-foreground hover:text-background disabled:opacity-60"
    >
      {pending ? "Trying again" : label}
    </button>
  );
}
