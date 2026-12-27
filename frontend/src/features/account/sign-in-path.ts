"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { hasBag } from "@/features/bag/bag-provider";
import { headingToCheckout } from "@/features/checkout/use-checkout-steps";

import { leaveSignIn } from "./send";
import { readMark } from "./use-signed-in";

/** The email a code went to, kept for this tab, so a phone that reloads the page while the shopper reads their mail comes back to the code. */
const SENT = "nv-code-sent";
/** A code works for ten minutes. */
const SENT_MS = 10 * 60_000;

/** Remembers the email a code just went to; "" forgets it. */
export function keepSent(email: string) {
  try {
    if (email) sessionStorage.setItem(SENT, `${Date.now()} ${email}`);
    else sessionStorage.removeItem(SENT);
  } catch {
    // Private windows may refuse storage; after a reload the shopper only types their email again.
  }
}

/** The email whose code can still be typed, or "". */
export function readSent(): string {
  try {
    const [at, email = ""] = (sessionStorage.getItem(SENT) ?? "").split(" ");
    return Date.now() - Number(at) < SENT_MS ? email : "";
  } catch {
    return "";
  }
}

/**
 * Keeps sign in on the shopper's path (G4):
 * - Someone who tapped Checkout, went back and then signed in from the home page or the bag still goes on to checkout,
 *   while there is something in the bag. From any other page they come back to that page.
 * - Signed in meanwhile (another tab, or back on this page from the history): the page is asked for again, and the
 *   server sends them on. Not while `done` shows the last step here.
 */
export function useSignInPath(next: string, done: boolean) {
  const router = useRouter();
  useEffect(() => {
    if ((next === "/" || next === "/bag") && hasBag() && headingToCheckout()) router.replace("/sign-in?next=%2Fcheckout");
  }, [next, router]);
  useEffect(() => {
    if (done) return;
    const check = () => {
      if (document.visibilityState === "visible" && readMark() !== "") leaveSignIn(window.location.pathname + window.location.search);
    };
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [done]);
}
