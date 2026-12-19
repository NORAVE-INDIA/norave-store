"use client";

import { ShieldCheck } from "lucide-react";

import { cn } from "@/lib/utils";

import { useNoteWords } from "./piece-note";

/**
 * The pre-order promise (U6), in Mission Control's words with a shield mark: under Reserve yours while a batch takes
 * reservations, and in checkout's Pay step when the bag holds a pre-order piece. It fades in with CSS like the piece
 * notes, and says nothing when the words are empty.
 */
export function PreorderPromise({ className }: { className?: string }) {
  const line = useNoteWords().preorder_promise.trim();
  if (!line) return null;
  return (
    <p
      className={cn(
        "flex items-start gap-2.5 text-sm text-pretty text-muted-foreground transition-opacity duration-300 ease-out starting:opacity-0 motion-reduce:transition-none",
        className,
      )}
    >
      <ShieldCheck aria-hidden strokeWidth={1.5} className="mt-0.5 size-4 shrink-0 text-foreground" />
      <span>{line}</span>
    </p>
  );
}
