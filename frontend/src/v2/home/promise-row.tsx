import { RefreshCw, ShieldCheck, Truck } from "lucide-react";

import type { FrameWords } from "@/lib/frame-words";

const ICONS = [Truck, RefreshCw, ShieldCheck] as const;
const promises = (words: FrameWords) => [words.promise_1, words.promise_2, words.promise_3];

const ROW = "container-page flex list-none flex-col gap-2.5 py-5 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-10 md:py-7";

/** The same three lines stacked under the product page's purchase, between hairlines. */
export function PromiseList({ words }: { words: FrameWords }) {
  return <PromiseRow words={words} className="flex list-none flex-col gap-3 border-y border-border py-5 text-sm text-muted-foreground" />;
}

/**
 * The promise row on the new store's bag page (Phase 19d, design 23; off the home page since 8 Dec 2026): delivery,
 * the size exchange and the refund before dispatch, in Mission Control's words, each with its mark in the highlight colour.
 */
export function PromiseRow({ words, className = ROW }: { words: FrameWords; className?: string }) {
  return (
    <ul aria-label="Our promises" className={className}>
      {promises(words).map((line, i) => {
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
