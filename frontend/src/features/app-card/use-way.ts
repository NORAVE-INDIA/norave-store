"use client";

import { useSyncExternalStore } from "react";

import { track } from "@/lib/analytics/track";
import { OFFER_EVENT } from "@/lib/app-card";
import { homeScreenWay, type System, systemOf, type Way } from "@/lib/home-screen";

/** Chrome's and Edge's own install offer; no browser type describes it yet. */
type Offer = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

declare global {
  interface Window {
    nvOffer?: Offer;
  }
  interface Navigator {
    /** iPhone and iPad: opened from the Home Screen. */
    standalone?: boolean;
  }
}

const setOffer = (offer: Offer | undefined) => {
  window.nvOffer = offer;
  window.dispatchEvent(new Event(OFFER_EVENT));
};

const device = () => ({
  ua: navigator.userAgent,
  touch: navigator.maxTouchPoints > 1,
  narrow: Math.min(window.screen.width, window.screen.height) < 700,
});

const wayNow = (): Way =>
  homeScreenWay({
    ...device(),
    standalone: navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches,
    offer: window.nvOffer !== undefined,
  });

function listen(on: () => void) {
  const mode = window.matchMedia("(display-mode: standalone)");
  window.addEventListener(OFFER_EVENT, on);
  mode.addEventListener("change", on);
  return () => {
    window.removeEventListener(OFFER_EVENT, on);
    mode.removeEventListener("change", on);
  };
}

/** How this device adds the store, "none" until the page wakes. Changes when the browser makes its offer. */
export const useWay = (): Way => useSyncExternalStore(listen, wayNow, () => "none");

/** The kind of device, in the browser only. */
export const systemNow = (): System => systemOf(device());

/** Counts one step of the card for Mission Control's visit timeline. */
export const count = (step: "shown" | "steps" | "dismissed" | "added" | "first_open" | "open") => track("app_card", { step, system: systemNow() });

/** Whether this is a computer, whose words say click and computer. */
export const onComputer = (): boolean => ["mac", "windows", "other"].includes(systemNow());

const ASK_EVENT = "nv-app-ask";

/** The footer link asks to add the store; the card (AppCard) answers it, so there is one way of asking and one set of steps. */
export const askToAdd = () => window.dispatchEvent(new Event(ASK_EVENT));

/** Listens for that, until the returned function is called. */
export function onAskToAdd(then: () => void) {
  window.addEventListener(ASK_EVENT, then);
  return () => window.removeEventListener(ASK_EVENT, then);
}

let asking = false;

/**
 * Asks with the browser's own box, where it made an offer. An offer can be used once, so it is let go whatever the
 * answer. "none": show the steps instead. "asking": its box is already open (a double tap), so do nothing.
 */
export async function askBrowser(): Promise<"accepted" | "dismissed" | "none" | "asking"> {
  if (asking) return "asking";
  const offer = window.nvOffer;
  if (!offer) return "none";
  asking = true;
  setOffer(undefined);
  try {
    await offer.prompt();
    return (await offer.userChoice).outcome;
  } catch {
    return "none";
  } finally {
    asking = false;
  }
}
