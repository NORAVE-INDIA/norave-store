"use client";

import { useSyncExternalStore } from "react";

function useMedia(query: string, onServer: boolean): boolean;
function useMedia(query: string, onServer: null): boolean | null;
function useMedia(query: string, onServer: boolean | null): boolean | null {
  return useSyncExternalStore<boolean | null>(
    (on) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => window.matchMedia(query).matches,
    () => onServer,
  );
}

/** True on a screen wide enough for a side panel (the bag, the size guide). Wide on the server, so nothing jumps on a computer. */
export function useWide(): boolean {
  return useMedia("(min-width: 768px)", true);
}

/** True from the width where the product page sets its photo beside the words (Tailwind's lg); null until the page wakes. */
export function useLarge(): boolean | null {
  return useMedia("(min-width: 1024px)", null);
}

/** True where a mouse can point at things; a phone's finger cannot, so hover only extras are shown another way there. */
export function useCanHover(): boolean {
  return useMedia("(hover: hover) and (pointer: fine)", true);
}
