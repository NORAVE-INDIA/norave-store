import { RefreshCw, ShieldCheck, Truck } from "lucide-react";

import type { FrameWords } from "@/lib/frame-words";

const ICONS = [Truck, RefreshCw, ShieldCheck] as const;

/**
 * The promise row under the new store's opening (Phase 19d, design 23): delivery, the size exchange and the refund
 * before dispatch, in Mission Control's words, each with its mark in the highlight colour.
 */
export function PromiseRow({ words }: { words: FrameWords }) {
  const lines = [words.promise_1, words.promise_2, words.promise_3];
  return (
    <ul aria-label="Our promises" className="container-page flex list-none flex-col gap-2.5 py-5 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-10 md:py-7">
      {lines.map((line, i) => {
        const Icon = ICONS[i];
        return (
          <li key={i} className="inline-flex items-center gap-2.5">
            <Icon aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-highlight" />
            {line}
          </li>
        );
      })}
    </ul>
  );
}
