/** The last few searches, kept on this device only. Nothing here ever reaches the store or Mission Control. */
const KEY = "norave.recent-searches";
const MAX = 5;
const MAX_LENGTH = 60;

function read(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list.filter((s): s is string => typeof s === "string" && s.length > 0 && s.length <= MAX_LENGTH).slice(0, MAX);
  } catch {
    return [];
  }
}

function write(list: string[]): string[] {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // A private window or full storage: the list is simply not kept.
  }
  return list;
}

export function readRecent(): string[] {
  return read();
}

/** Puts the search first, once (the same words in other letter case count as the same search). */
export function rememberSearch(term: string): string[] {
  const same = term.toLowerCase();
  return write([term, ...read().filter((t) => t.toLowerCase() !== same)].slice(0, MAX));
}

export function forgetSearch(term: string): string[] {
  return write(read().filter((t) => t !== term));
}
