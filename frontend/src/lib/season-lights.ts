"use client";

import { useSyncExternalStore } from "react";

/**
 * The shopper's own switch for the festive lights (W3), kept on this device. Off gives the everyday opening back; the
 * season's words stay. The mark on <html> lets the page's styles follow before anything has loaded.
 */
const KEY = "norave-lights";
const MARK = "data-lights";
const CHANGED = "norave:lights";

/** Put on every page while a season is set, before the first paint. */
export const lightsScript = `(function(){try{if(localStorage.getItem("${KEY}")==="off")document.documentElement.setAttribute("${MARK}","off")}catch(e){}})();`;

const lightsOn = () => document.documentElement.getAttribute(MARK) !== "off";

export function setFestiveLights(on: boolean): void {
  if (on) document.documentElement.removeAttribute(MARK);
  else document.documentElement.setAttribute(MARK, "off");
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {
    // Storage can be blocked; the switch then lasts until the page is left.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

export const useFestiveLights = () => useSyncExternalStore(subscribe, lightsOn, () => true);
