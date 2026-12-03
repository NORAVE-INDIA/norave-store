"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Keeps a phone's connection open through mobile networks; not a poll, nothing is asked for. */
const KEEP_OPEN_MS = 50_000;
/** Opens in a row that fail before the page stops trying until it is looked at again. */
export const GIVE_UP_AFTER = 5;

/**
 * Where an order page opens its live connection: /live on this site, which the store's edge passes to the order's
 * room after checking the shopper owns it, or (key) that the tracking link's own key opens it. A local run has no
 * edge, so there is none unless NEXT_PUBLIC_LIVE_URL names one.
 */
export function orderLiveAddress(loc: { protocol: string; host: string; hostname: string }, number: string, override?: string, key?: string): string | null {
  const local = loc.hostname === "localhost" || loc.hostname === "127.0.0.1";
  const base = override || (local ? "" : `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}/live`);
  return base ? `${base}?order=${encodeURIComponent(number)}${key ? `&k=${encodeURIComponent(key)}` : ""}` : null;
}

/** Whether a message from the room says this order changed (a pong or anything else is not). */
export function isOrderNote(data: unknown): boolean {
  if (typeof data !== "string" || data === "pong") return false;
  try {
    return (JSON.parse(data) as { topic?: unknown } | null)?.topic === "orders";
  } catch {
    return false;
  }
}

/** The wait before trying again after a drop: 1, 2, 4 and up to 30 seconds. */
export function retryAfter(tries: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.min(tries, 5));
}

/**
 * Live updates on the shopper's own order page (S12g-2b): when the order changes (paid, packed, on its way, a courier
 * scan, a refund) the page reads itself again at once, with no reload. After a dropped connection comes back it reads
 * once to catch up. Nothing is ever asked for on a timer, and the page works as before when live updates are off.
 */
export function OrderLive({ number, trackKey }: { number: string; trackKey?: string }) {
  const router = useRouter();
  useEffect(() => {
    const address = orderLiveAddress(window.location, number, process.env.NEXT_PUBLIC_LIVE_URL, trackKey);
    if (!address) return;
    let ws: WebSocket | null = null;
    let tries = 0;
    let dropped = false;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let keepOpen: ReturnType<typeof setInterval> | undefined;

    const open = () => {
      ws = new WebSocket(address);
      ws.onopen = () => {
        tries = 0;
        if (dropped) router.refresh();
        dropped = false;
        keepOpen = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), KEEP_OPEN_MS);
      };
      ws.onmessage = (e) => {
        if (isOrderNote(e.data)) router.refresh();
      };
      ws.onclose = () => {
        clearInterval(keepOpen);
        if (stopped) return;
        dropped = true;
        // Failing again and again (signed out, or live updates off): rest until the shopper comes back to the tab.
        if (tries >= GIVE_UP_AFTER) return;
        retry = setTimeout(open, retryAfter(tries++));
      };
    };
    const onLook = () => {
      if (document.visibilityState === "visible" && tries >= GIVE_UP_AFTER && ws?.readyState !== WebSocket.OPEN) {
        tries = 0;
        open();
      }
    };
    open();
    document.addEventListener("visibilitychange", onLook);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onLook);
      clearTimeout(retry);
      clearInterval(keepOpen);
      ws?.close();
    };
  }, [number, trackKey, router]);
  return null;
}
