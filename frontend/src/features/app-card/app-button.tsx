"use client";

import { MonitorDown, SquarePlus } from "lucide-react";
import { domAnimation, LazyMotion, m } from "motion/react";

import type { AppWords } from "@/lib/app-words";
import { duration, ease } from "@/lib/motion";

import { askToAdd, onComputer, useWay } from "./use-way";

/**
 * The footer's way to add the store, there even while the card rests. The card answers it (AppCard): the browser's own
 * box where it offers one, else the steps. Nothing inside the app, or where the browser cannot add at all.
 */
export function AppButton({ words, className }: { words: AppWords; className: string }) {
  const way = useWay();
  if (way === "app" || way === "none") return null;
  const computer = onComputer();
  const Icon = computer ? MonitorDown : SquarePlus;
  return (
    <LazyMotion features={domAnimation}>
      {/* Known only once the page wakes, so it fades in. */}
      <m.button type="button" onClick={askToAdd} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: duration.base, ease }} className={className}>
        <Icon aria-hidden strokeWidth={1.5} className="size-4 shrink-0" />
        {computer ? words.link_computer : words.link_phone}
      </m.button>
    </LazyMotion>
  );
}
