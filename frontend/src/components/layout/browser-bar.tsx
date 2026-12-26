"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { useResolvedTheme } from "@/lib/theme/theme-store";

/**
 * Keeps the phone's own bar around the page in the page's colour (W3). The page's head can only follow the device, so a
 * shopper on a light phone reading the dark store had a white bar over it.
 */
export function BrowserBar() {
  const theme = useResolvedTheme();
  const page = usePathname(); // the new page may bring the head's own colours back
  useEffect(() => {
    const colour = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
    if (colour) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", colour));
  }, [theme, page]);
  return null;
}
