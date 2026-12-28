"use client";

import { useSyncExternalStore } from "react";

/** The shopper's own switch for the moving colours on the women's side, kept on this device. */
const KEY = "norave-colours";
const CHANGED = "norave:colours";

let held: boolean | null = null;

const isHeld = () => {
  if (held === null) {
    try {
      held = localStorage.getItem(KEY) === "still";
    } catch {
      held = false; // Storage can be blocked; the switch then lasts until the page is left.
    }
  }
  return held;
};

export function holdColours(on: boolean): void {
  held = on;
  try {
    if (on) localStorage.setItem(KEY, "still");
    else localStorage.removeItem(KEY);
  } catch {
    // As above.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

export const useColoursHeld = () => useSyncExternalStore(subscribe, isHeld, () => false);
