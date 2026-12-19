/**
 * The pieces looked at lately (U3), kept on this device only: slugs, newest first. Nothing here reaches the store or
 * Mission Control. Read with useSyncExternalStore, so another tab's change shows here too.
 */
const KEY = "norave.viewed";
/** Slugs kept on the device; the row shows fewer. */
export const VIEWED_KEPT = 12;
const SLUG = /^[a-z0-9-]{1,120}$/;

const listeners = new Set<() => void>();

export function subscribeViewed(changed: () => void) {
  listeners.add(changed);
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
}

/** The kept slugs as stored, so the same list reads as the same snapshot. */
export function viewedSnapshot(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** The kept slugs from a snapshot: valid ones only, once each, newest first. */
export function viewedList(snapshot: string): string[] {
  try {
    const list: unknown = JSON.parse(snapshot || "[]");
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter((s): s is string => typeof s === "string" && SLUG.test(s)))].slice(0, VIEWED_KEPT);
  } catch {
    return [];
  }
}

function write(list: string[]) {
  try {
    if (list.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, VIEWED_KEPT)));
  } catch {
    // A private window or full storage: the list is simply not kept.
  }
  listeners.forEach((changed) => changed());
}

/** Puts a piece first. Nothing changes when it is already first, so a reload does not stir the row. */
export function rememberViewed(slug: string) {
  const now = viewedList(viewedSnapshot());
  if (!SLUG.test(slug) || now[0] === slug) return;
  write([slug, ...now.filter((s) => s !== slug)]);
}

/** Drops pieces no longer on the store. */
export function forgetViewed(gone: string[]) {
  const now = viewedList(viewedSnapshot());
  const left = now.filter((s) => !gone.includes(s));
  if (left.length !== now.length) write(left);
}

export function clearViewed() {
  write([]);
}
