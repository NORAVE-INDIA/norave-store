"use client";

import { useEffect, useState } from "react";

/** A field the shopper types in. */
export const FIELD = ":is(input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable])";

/** True while the shopper types in a field, so the dock and the Home Screen card step aside for the keyboard. */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const field = (t: EventTarget | null) => t instanceof HTMLElement && t.matches(FIELD);
    const on = (e: FocusEvent) => field(e.target) && setTyping(true);
    const off = (e: FocusEvent) => field(e.target) && setTyping(false);
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => {
      document.removeEventListener("focusin", on);
      document.removeEventListener("focusout", off);
    };
  }, []);
  return typing;
}
