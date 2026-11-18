"use client";

import { type RefObject, useEffect, useState } from "react";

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

/** Phones and tablets: a touch screen or a narrow one. These have the least to spare while a page loads. */
function isHandheld(): boolean {
  return window.matchMedia("(pointer: coarse), (max-width: 767px)").matches;
}

/**
 * Like useAfterPaint, but on phones and tablets it first waits for the whole page to finish loading, so the 3D hat
 * never slows the first screen there; the ink drawing shows meanwhile. Computers keep the early start.
 */
export function useAfterPageLoad(delayMs = 1200): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let idle = 0;
    let timer = 0;
    const go = () => setReady(true);
    const whenIdle = () => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(go, { timeout: delayMs });
      else timer = window.setTimeout(go, delayMs);
    };
    if (!isHandheld() || document.readyState === "complete") whenIdle();
    else window.addEventListener("load", whenIdle, { once: true });
    return () => {
      window.removeEventListener("load", whenIdle);
      if (idle) window.cancelIdleCallback?.(idle);
      window.clearTimeout(timer);
    };
  }, [delayMs]);
  return ready;
}

/**
 * False until the element comes within about a screen of the view, then true for good, so a 3D scene further down
 * the page starts loading only as the shopper scrolls towards it.
 */
export function useNearView(ref: RefObject<Element | null>, margin = "100% 0px"): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    // Every browser that can draw the 3D scenes has IntersectionObserver.
    if (!el || near) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        setNear(true);
        io.disconnect();
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin, near]);
  return near;
}
