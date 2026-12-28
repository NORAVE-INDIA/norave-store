"use client";

import { useSyncExternalStore } from "react";

import {
  EVENING,
  THEME_CHANGE_EVENT,
  THEME_COOKIE,
  isThemePreference,
  resolveTheme,
  savedTheme,
  type ResolvedTheme,
  type ThemePreference,
} from "./theme";

/** Current preference, as set on <html> by the theme script. */
export function getThemePreference(): ThemePreference {
  const v = document.documentElement.getAttribute("data-theme-pref");
  return isThemePreference(v) ? v : "system";
}

/** Whether the phone or computer itself is set to dark. */
export function getDeviceDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function show(pref: ThemePreference): void {
  const d = document.documentElement;
  d.setAttribute("data-theme-pref", pref);
  d.setAttribute("data-theme", resolveTheme(pref, getDeviceDark()));
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/** Saves the choice for a year and applies it at once, everywhere on the page. It ends the season's evening. */
export function setThemePreference(pref: ThemePreference): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${THEME_COOKIE}=${pref}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  document.documentElement.removeAttribute(EVENING);
  show(pref);
}

/** The season's evening (W3): the dark theme for a shopper who never picked one, and theirs again when it ends. */
export function setEvening(on: boolean): void {
  const d = document.documentElement;
  if (on === d.hasAttribute(EVENING)) return;
  const saved = savedTheme(document.cookie);
  if (on && saved) return;
  d.toggleAttribute(EVENING, on);
  show(on ? "dark" : (saved ?? "system"));
}

export function subscribeTheme(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange);
}

/** The theme on screen right now, also when "Device" picked it. */
export function getResolvedTheme(): ResolvedTheme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** Calls back whenever the theme on screen changes, whatever changed it. */
export function subscribeResolvedTheme(onChange: () => void): () => void {
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}

export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribeResolvedTheme, getResolvedTheme, () => "light" as const);
}
