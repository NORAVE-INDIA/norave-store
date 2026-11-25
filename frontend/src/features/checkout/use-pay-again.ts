"use client";

import { useEffect, useState } from "react";

const KEY = "norave:pay-again-at";

function readSaved(): number {
  try {
    const at = Number(sessionStorage.getItem(KEY));
    return at > Date.now() ? at : 0;
  } catch {
    return 0;
  }
}

function save(at: number) {
  try {
    if (at) sessionStorage.setItem(KEY, String(at));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Private browsing can refuse storage: the countdown still runs, it just does not survive a refresh.
  }
}

/**
 * The wait before Pay works again, after the store said this shopper's checkouts are still open. The store sends the
 * seconds left, so the count runs on this device's own clock; the end is kept for the tab, so a refresh keeps
 * counting from where it was.
 */
export function usePayAgain() {
  const [until, setUntil] = useState(0);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    // A saved wait is read after the first paint: the server render has no storage, and both renders must match.
    const at = until || readSaved();
    if (!at) return;
    const tick = () => {
      const s = Math.ceil((at - Date.now()) / 1000);
      if (s > 0) return setLeft(s);
      clearInterval(t);
      setLeft(0);
      setUntil(0);
      save(0);
    };
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [until]);

  const waitFor = (seconds: number) => {
    const at = Date.now() + seconds * 1000;
    save(at);
    setUntil(at);
  };

  return { left, waitFor };
}

/** 161 seconds as 2:41. */
export function minutesAndSeconds(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
