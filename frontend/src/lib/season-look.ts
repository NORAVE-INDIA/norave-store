"use client";

import { useSyncExternalStore } from "react";

import type { SeasonLook } from "@/lib/season";

/**
 * The look on show right now, for everything festive on the page. SeasonMark is the only clock: it says here what it
 * marks, so the words, the window and the theme always change together.
 */
export type ShownLook = SeasonLook | "off";

let shown: ShownLook | null = null;
const listeners = new Set<() => void>();

/** Said by SeasonMark alone; null once it has left the page. */
export function showLook(look: ShownLook | null): void {
  if (look === shown) return;
  shown = look;
  listeners.forEach((tell) => tell());
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

/** `first` is the look the server drew the page with, kept until SeasonMark has spoken. */
export const useSeasonLook = (first: ShownLook): ShownLook => useSyncExternalStore(subscribe, () => shown ?? first, () => first);
