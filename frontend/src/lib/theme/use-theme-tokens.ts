"use client";

import { useLayoutEffect, useState } from "react";

import { subscribeSide } from "../side/side-store";
import { subscribeResolvedTheme } from "./theme-store";

/**
 * The live values of design tokens (for example "--ink") as CSS colour strings,
 * for canvas and WebGL work that cannot read CSS variables itself. Updates when
 * the theme, or the side of the store, changes. Empty strings on the server.
 */
export function useThemeTokens<const T extends readonly string[]>(names: T): Record<T[number], string> {
  const read = () => {
    const out = {} as Record<T[number], string>;
    if (typeof document === "undefined") return out;
    const style = getComputedStyle(document.documentElement);
    for (const n of names) out[n as T[number]] = style.getPropertyValue(n).trim();
    return out;
  };
  const [tokens, setTokens] = useState(read);
  useLayoutEffect(() => {
    const again = () =>
      setTokens((was) => {
        const now = read();
        return names.every((n) => was[n as T[number]] === now[n as T[number]]) ? was : now;
      });
    // The router keeps a page that was left asleep, not listening: when it wakes it looks again, before it is painted.
    again();
    const stops = [subscribeResolvedTheme(again), subscribeSide(again)];
    return () => stops.forEach((stop) => stop());
  }, [names]); // eslint-disable-line react-hooks/exhaustive-deps
  return tokens;
}
