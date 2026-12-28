import type { Season } from "@/lib/season";
import { lookSince } from "@/lib/season-look";

/** Whether a season's drawing may move on this device, and whether someone saw the year turn. Read by his window and by her pearls. */

/** Remembered for the visit once this device could not keep up, so it is not asked to try again on every page. */
export const STILL_KEY = { window: "norave-window-still", pearls: "norave-pearls-still" } as const;
type StillKey = (typeof STILL_KEY)[keyof typeof STILL_KEY];

export const onceStill = (key: StillKey) => {
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false; // Storage can be blocked; the drawing then simply tries again.
  }
};
export const keepStill = (key: StillKey) => {
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Nothing to remember with, nothing lost.
  }
};

/** Phones asked to use less data keep the picture. */
export const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** How long after the year turned a page still counts as here for it: a page kept for an hour, or a phone that slept, does not. */
const HERE = 60_000;
/** Whether the look on show changed just now, by the dates, in front of someone. */
export const justTurned = (season: Season) => {
  const from = season.runs.find((r) => r.look === "new_year")?.from;
  return from !== undefined && lookSince() - from < HERE && document.visibilityState === "visible";
};
