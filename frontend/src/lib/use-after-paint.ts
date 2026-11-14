"use client";

import { useEffect, useState } from "react";

/**
 * False until the page has painted and the browser is idle (or the delay has passed, whichever the browser
 * allows), so heavy work such as the 3D scenes never competes with the first screen.
 */
export function useAfterPaint(delayMs = 1200): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const go = () => setReady(true);
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(go, { timeout: delayMs });
      return () => window.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(go, delayMs);
    return () => window.clearTimeout(id);
  }, [delayMs]);
  return ready;
}
