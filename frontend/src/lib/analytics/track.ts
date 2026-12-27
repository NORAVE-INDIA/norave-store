/**
 * What the shopper does, queued in the page and sent in small batches to the store's own /api/events. Never what
 * they type in a form, never anything personal. Only client code calls this.
 */

export type EventProps = Record<string, string | number | boolean>;
type TrackedEvent = { name: string; path: string; at: string; props: EventProps };

/** A batch leaves a few seconds after the first event in it, or at once when it is full. */
const FLUSH_MS = 4000;
const MAX_BATCH = 40;
const MAX_URL = 600;

let queue: TrackedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let landing: string | null = null;
let referrer = "";
/** Batches that left by fetch and have not been answered yet, so settle() can wait for them too. */
const inFlight = new Set<Promise<unknown>>();

/** Where this tab first landed and what sent it there, read once when the store first loads in the tab. */
function start() {
  if (landing !== null) return;
  landing = `${location.pathname}${location.search}`.slice(0, MAX_URL);
  referrer = document.referrer.slice(0, MAX_URL);
}

function send(events: TrackedEvent[], beacon: boolean) {
  const body = JSON.stringify({ landing, referrer, events });
  if (beacon && typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" }))) return;
  // Counting must never get in the shopper's way: a lost batch is simply lost.
  watch(fetch("/api/events", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true, credentials: "same-origin" }).catch(() => null));
}

/** Remembers a send until it is answered. */
function watch(sent: Promise<unknown>) {
  inFlight.add(sent);
  void sent.finally(() => inFlight.delete(sent));
}

/** Sends what is waiting. On leaving the page it goes by beacon, which the browser finishes even after the page is gone. */
export function flush(beacon = false) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  while (queue.length > 0) send(queue.splice(0, MAX_BATCH), beacon);
}

/**
 * Sends what is waiting and waits for the store to answer (at most two seconds), so the visit the shopper has been
 * on is known before something that belongs to it, like joining a list, is saved. Never throws.
 */
export async function settle(): Promise<void> {
  if (typeof window === "undefined") return;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  // A batch that already left and is still on its way counts too: the visit is not known until it is answered.
  while (queue.length > 0) {
    const body = JSON.stringify({ landing, referrer, events: queue.splice(0, MAX_BATCH) });
    watch(fetch("/api/events", { method: "POST", body, headers: { "content-type": "application/json" }, credentials: "same-origin" }).catch(() => null));
  }
  if (inFlight.size === 0) return;
  let cap: ReturnType<typeof setTimeout> | undefined;
  const capped = new Promise((resolve) => {
    cap = setTimeout(resolve, 2000);
  });
  try {
    await Promise.race([Promise.all([...inFlight]), capped]);
  } finally {
    clearTimeout(cap);
  }
}

/** Records one thing the shopper did, on this page or on `path` when it is about a page already left. */
export function track(name: string, props: EventProps = {}, path?: string) {
  // The private preview of a draft is the team looking, never a shopper.
  if (typeof window === "undefined" || location.pathname === "/preview") return;
  start();
  queue.push({ name, path: (path ?? location.pathname).slice(0, 300), at: new Date().toISOString(), props });
  if (queue.length >= MAX_BATCH) flush();
  else if (!timer) timer = setTimeout(() => flush(), FLUSH_MS);
}

/** The product a product page is about, from its address, or "" elsewhere. */
export function productSlugHere(): string {
  return /^\/products\/([a-z0-9-]{1,120})$/.exec(location.pathname)?.[1] ?? "";
}

/** For tests: forget everything queued and where the tab landed. */
export function resetTracker() {
  queue = [];
  inFlight.clear();
  landing = null;
  referrer = "";
  if (timer) clearTimeout(timer);
  timer = null;
}
