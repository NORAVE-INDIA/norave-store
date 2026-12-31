"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { useSide } from "@/lib/side/side-store";
import { useResolvedTheme } from "@/lib/theme/theme-store";

/** Her diamond in blush and turquoise, the same as her-mark in women.css. */
const HER_ICON = "/brand/women/icon.svg";

/**
 * Keeps the phone's own bar around the page in the page's colour (W3). The page's head can only follow the device, so a
 * shopper on a light phone reading the dark store had a white bar over it. On the women's side the browser tab's diamond
 * takes her colours too. Google shows one icon for a whole site, from the home page, so there it stays black.
 */
export function BrowserBar() {
  const theme = useResolvedTheme();
  const side = useSide();
  const page = usePathname(); // the new page may bring the head's own colours back
  useEffect(() => {
    const colour = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
    if (colour) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", colour));
  }, [theme, side, page]);
  useEffect(() => {
    if (side !== "women") return;
    // One more icon beside the head's own, which Next puts back as pages arrive. Of two that fit, browsers take the last.
    const icon = document.createElement("link");
    Object.assign(icon, { rel: "icon", type: "image/svg+xml", href: HER_ICON });
    icon.setAttribute("sizes", "any");
    const keepLast = () => {
      if ([...document.head.querySelectorAll('link[rel="icon"]')].at(-1) !== icon) document.head.append(icon);
    };
    keepLast();
    const watch = new MutationObserver(keepLast);
    watch.observe(document.head, { childList: true });
    return () => {
      watch.disconnect();
      icon.remove();
    };
  }, [side]);
  return null;
}
