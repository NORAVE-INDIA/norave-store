"use client";

import { useEffect, useState } from "react";

import { subscribeResolvedTheme } from "./theme-store";

/**
 * The live values of design tokens (for example "--ink") as CSS colour strings,
 * for canvas and WebGL work that cannot read CSS variables itself. Updates when
 * the theme changes. Empty strings on the server.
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
  useEffect(() => subscribeResolvedTheme(() => setTokens(read())), [names]); // eslint-disable-line react-hooks/exhaustive-deps
  return tokens;
}
