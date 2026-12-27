import { Gift, RefreshCw, ShieldCheck, Truck } from "lucide-react";

import type { FrameWords } from "@/lib/frame-words";

const ICONS = [Truck, RefreshCw, ShieldCheck, Gift] as const;
const promises = (words: FrameWords) => [words.promise_1, words.promise_2, words.promise_3, words.promise_4];

const ROW = "container-page flex list-none flex-col gap-2.5 py-5 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-10 md:py-7";

/** The same lines stacked under the product page's purchase, between hairlines; no size exchange on a piece that comes in one size. */
export function PromiseList({ words, sizes }: { words: FrameWords; sizes: boolean }) {
  return <PromiseRow words={words} sizes={sizes} className="flex list-none flex-col gap-3 border-y border-border py-5 text-sm text-muted-foreground" />;
}

/**
 * The promise row on the new store's bag page (Phase 19d, design 23; off the home page since 8 Dec 2026): delivery,
 * the size exchange, the refund before dispatch and the gift note, in Mission Control's words, each with its mark in the highlight colour.
 */
export function PromiseRow({ words, sizes, className = ROW }: { words: FrameWords; sizes: boolean; className?: string }) {
  return (
    <ul aria-label="Our promises" className={className}>
      {promises(words).map((line, i) => {
        // The second promise is the size exchange, so it is left out when no piece here has another size to change to.
        if (i === 1 && !sizes) return null;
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
