import { z } from "zod";

import { YEAR_S } from "./analytics/ids";

/**
 * What the Home Screen card remembers on this device (HOME-SCREEN-APP-PLAN.md, HS4). The page reads these, so they
 * are not HttpOnly; the store's own route sets them, because Safari forgets a cookie set by a script after 7 days.
 */
export const APP_COOKIE = {
  /** "rest" while the card stays away, "added" for a year once it is added, or how many visits have ignored it so far. */
  card: "nv_card",
  /** The card was already shown this visit. */
  shown: "nv_cs",
  /** The store was opened as the app here: "1", or "2" once the app has offered its sign in line. */
  app: "nv_app",
} as const;

const HERE = "/api/app-card";
const DAY_S = 24 * 60 * 60;
export const REST_S = 30 * DAY_S;
/** Half a day, so one long look around the store never shows the card twice. */
export const SHOWN_S = DAY_S / 2;
/** Ignored in this many visits, the card rests as if the shopper had said Not now. */
export const IGNORED_MAX = 3;

/** shown: the card appeared. later: closed, or the steps opened. added: on the Home Screen. opened: running as the app. offered: its sign in line showed. */
export const APP_ANSWERS = ["shown", "later", "added", "opened", "offered"] as const;
export type AppAnswer = (typeof APP_ANSWERS)[number];

/** Whether the card stays away, for a while or because it is added. */
export const resting = (card: string | undefined): boolean => card === "rest" || card === "added";

type Write = { name: string; value: string; maxAge: number };

/** What to remember for an answer, given what the card's cookie holds now. */
export function appCookies(answer: AppAnswer, card: string | undefined): Write[] {
  const rest: Write = { name: APP_COOKIE.card, value: "rest", maxAge: REST_S };
  switch (answer) {
    case "shown": {
      const seen: Write = { name: APP_COOKIE.shown, value: "1", maxAge: SHOWN_S };
      if (resting(card)) return [seen];
      const times = (Number(card) || 0) + 1;
      return [seen, times >= IGNORED_MAX ? rest : { name: APP_COOKIE.card, value: String(times), maxAge: YEAR_S }];
    }
    case "later":
      // Looking at the steps again from the footer never shortens the year of someone who added it.
      return card === "added" ? [] : [rest];
    case "added":
      return [{ name: APP_COOKIE.card, value: "added", maxAge: YEAR_S }];
    case "opened":
      return [{ name: APP_COOKIE.app, value: "1", maxAge: YEAR_S }];
    case "offered":
      return [{ name: APP_COOKIE.app, value: "2", maxAge: YEAR_S }];
  }
}

/** One of these cookies as the page sees it now, "" when it is not there. Read fresh each time: another tab may have answered. */
export function readAppCookie(name: string): string {
  return document.cookie.split("; ").find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
}

/** Tells the store, which remembers it. Never in the shopper's way: a lost answer only means the card may ask again. */
export function answerApp(did: AppAnswer): void {
  void fetch(HERE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ did }), keepalive: true }).catch(() => {});
}

/**
 * The kinds of device this shopper's account opened the store on as an app lately, asked once per page load. Safari
 * cannot say whether the icon is there, so this is the only way to know on an iPhone. Unknown is none.
 */
let asked: Promise<string[]> | null = null;
export function accountApps(): Promise<string[]> {
  asked ??= fetch(HERE, { cache: "no-store" })
    .then(async (r) => (r.ok ? z.object({ systems: z.array(z.string()) }).parse(await r.json()).systems : []))
    .catch(() => []);
  return asked;
}

/** Keeps on the account that the store was opened as an app on this kind of device. */
export function tellAccount(system: string): void {
  void fetch(HERE, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ system }), keepalive: true }).catch(() => {});
}

/** Says the browser's install offer came or was used (window.nvOffer). */
export const OFFER_EVENT = "nv-offer";

/**
 * Keeps the browser's install offer from the first moment of the page, since it can come before the page has woken.
 * The browser's own prompt is held back only while our card is there to ask instead.
 */
export const offerScript = `window.addEventListener("beforeinstallprompt",function(e){window.nvOffer=e;if(!/(^|; )${APP_COOKIE.card}=(rest|added)/.test(document.cookie))e.preventDefault();window.dispatchEvent(new Event("${OFFER_EVENT}"))})`;
