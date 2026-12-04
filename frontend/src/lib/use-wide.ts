"use client";

import { useSyncExternalStore } from "react";

/** The width where a side panel opens from the right; narrower screens open it up from the bottom. */
const WIDE = "(min-width: 768px)";

/** True on a screen wide enough for a side panel (the bag, the size guide). Wide on the server, so nothing jumps on a computer. */
export function useWide(): boolean {
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}
