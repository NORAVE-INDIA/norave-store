"use client";

import { useSyncExternalStore } from "react";

import type { Place, SeasonLook } from "@/lib/season";
import { useFestiveLights } from "@/lib/season-lights";

/**
 * The look on show right now, for everything festive on the page. SeasonMark is the only clock: it says here what it
 * marks, so the words, the window, the lights and the theme always change together.
 */
export type ShownLook = SeasonLook | "off";

let shown: ShownLook | null = null;
/** What is lit on this page (W4): the look, each place, and "quiet". Kept on <html> too, where the styles read it. */
let glow = "";
/** The server's time when this look was first said. */
let since = 0;
const listeners = new Set<() => void>();

/** Said by SeasonMark alone; null once it has left the page. */
export function showLook(look: ShownLook | null, lit = "", now = 0): void {
  if (look === shown && lit === glow) return;
  if (look !== shown) since = now;
  shown = look;
  glow = lit;
  if (lit) document.documentElement.setAttribute("data-glow", lit);
  else document.documentElement.removeAttribute("data-glow");
  listeners.forEach((tell) => tell());
}

/** The server's time when the look on show was first said, to tell someone here as it changed from someone who came later. */
export const lookSince = () => since;

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

/** `first` is the look the server drew the page with, kept until SeasonMark has spoken. */
export const useSeasonLook = (first: ShownLook): ShownLook => useSyncExternalStore(subscribe, () => shown ?? first, () => first);

/** What is lit now, for a light drawn by script. The rest are styles (styles/season.css) and read the same mark. */
export type Glow = { look: SeasonLook; quiet: boolean };

/** The light in one place, or null: the everyday store, a place switched off, checkout, or a shopper without the lights. `any` is any look at all. */
export function useGlow(place: Place | "any"): Glow | null {
  const lit = useSyncExternalStore(subscribe, () => glow, () => "");
  const on = useFestiveLights();
  const marks = lit.split(" ");
  if (!on || !lit || (place !== "any" && !marks.includes(place))) return null;
  return { look: marks[0] as SeasonLook, quiet: marks.includes("quiet") };
}
