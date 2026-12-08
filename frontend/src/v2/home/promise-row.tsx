import { RefreshCw, ShieldCheck, Truck } from "lucide-react";

import type { FrameWords } from "@/lib/frame-words";
import { cn } from "@/lib/utils";

import { GLASS } from "../look";

const ICONS = [Truck, RefreshCw, ShieldCheck] as const;

const ROW = "container-page flex list-none flex-col gap-2.5 py-5 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-10 md:py-7";

/** The same three lines stacked under the product page's purchase, between hairlines. */
export function PromiseList({ words }: { words: FrameWords }) {
  return <PromiseRow words={words} className="flex list-none flex-col gap-3 border-y border-border py-5 text-sm text-muted-foreground" />;
}

/**
 * The promise row under the new store's opening (Phase 19d, design 23): delivery, the size exchange and the refund
 * before dispatch, in Mission Control's words, each with its mark in the highlight colour.
 */
export function PromiseRow({ words, className = ROW, glass = false }: { words: FrameWords; className?: string; glass?: boolean }) {
  const lines = [words.promise_1, words.promise_2, words.promise_3];
  if (glass) return <GlassPromises lines={lines} />;
  return (
    <ul aria-label="Our promises" className={className}>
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

/** The home page's Aurora promises (design 18): three glass cards, each mark in a ring above its line set large. */
function GlassPromises({ lines }: { lines: string[] }) {
  return (
    <ul aria-label="Our promises" className="container-page grid list-none gap-3 py-10 md:grid-cols-3 md:gap-5 md:py-16">
      {lines.map((line, i) => {
        const Icon = ICONS[i];
        return (
          <li key={i} data-glass className={cn(GLASS, "flex flex-col gap-8 p-6 md:gap-10 md:p-7")}>
            <span className="grid size-10 place-items-center rounded-full shadow-[inset_0_0_0_1px_var(--glass-line)]">
              <Icon aria-hidden strokeWidth={1.5} className="size-4 text-highlight" />
            </span>
            <span className="font-luxe text-[clamp(1.5rem,2.2vw,2rem)] leading-[1.1] font-light text-pretty text-foreground">{line}</span>
          </li>
        );
      })}
    </ul>
  );
}
