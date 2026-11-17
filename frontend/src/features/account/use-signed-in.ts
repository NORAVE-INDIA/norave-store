"use client";

import { useSyncExternalStore } from "react";

import { ACCOUNT_MARK } from "@/lib/api/account";

function read(): boolean {
  return document.cookie.split(";").some((c) => c.trim() === `${ACCOUNT_MARK}=1`);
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
  return useSyncExternalStore(listen, read, () => false);
}
