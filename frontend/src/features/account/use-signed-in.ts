"use client";

import { useSyncExternalStore } from "react";

import { ACCOUNT_MARK, MARK } from "@/lib/api/account";

/** This sign in's mark, or "" when signed out. */
export function readMark(): string {
  for (const c of document.cookie.split(";")) {
    const [k, v = ""] = c.trim().split("=");
    if (k === ACCOUNT_MARK && MARK.test(v)) return v;
  }
  return "";
}

function listen(on: () => void) {
  window.addEventListener("focus", on);
  document.addEventListener("visibilitychange", on);
  return () => {
    window.removeEventListener("focus", on);
    document.removeEventListener("visibilitychange", on);
  };
}

/**
 * Whether this browser is signed in, from the readable mark beside the private session cookie. Read again when the
 * shopper comes back to the tab, so signing in or out in another tab shows here too. False while the page is drawn on
 * the server, so cached pages never depend on who is looking.
 */
export function useSignedIn(): boolean {
  return useAccountMark() !== "";
}

/** This sign in's mark ("" when signed out), which keys the photo's address. "" while drawn on the server. */
export function useAccountMark(): string {
  return useSyncExternalStore(listen, readMark, () => "");
}
