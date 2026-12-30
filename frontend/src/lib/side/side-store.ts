"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

import { track } from "@/lib/analytics/track";

import { isSide, type Side, SIDE_DAYS, SIDE_KEY, sideOfAddress, TEAM_SIDE_COOKIE, type WomenState } from "./side";

const root = () => document.documentElement;

/** The side on screen, as the script before paint or settleSide set it on <html>. */
export const sideNow = (): Side => (root().getAttribute("data-side") === "women" ? "women" : "men");

export function subscribeSide(onChange: () => void): () => void {
  const mo = new MutationObserver(onChange);
  mo.observe(root(), { attributes: true, attributeFilter: ["data-side", "data-women"] });
  return () => mo.disconnect();
}

/** The side on screen. The page from the server is the same for everybody, so it starts as men. */
export const useSide = (): Side => useSyncExternalStore(subscribeSide, sideNow, () => "men" as const);

/** The side to ask the store for in a search from here: none while this shopper has only one store. */
export const useAskSide = (): Side | null => useSyncExternalStore(subscribeSide, () => (root().hasAttribute("data-women") ? sideNow() : null), () => null);

const cookieHas = (pair: string) => document.cookie.split(";").some((p) => p.trim() === pair);

/** The side this shopper was on: this visit's first, else the one they once picked. */
function noted(): Side {
  try {
    const visit = sessionStorage.getItem(SIDE_KEY);
    if (isSide(visit)) return visit;
  } catch {
    // Storage can be blocked; the picked side still counts.
  }
  return cookieHas(`${SIDE_KEY}=women`) ? "women" : "men";
}

function show(side: Side): void {
  try {
    sessionStorage.setItem(SIDE_KEY, side);
  } catch {
    // Then the side lasts as long as this page.
  }
  if (root().getAttribute("data-side") !== side) root().setAttribute("data-side", side);
}

/** Counts the page as this side's, for Mission Control's visits: by what the page is, never by the choice kept in the browser. */
export function countSide(side: Side): void {
  if (root().hasAttribute("data-women")) track("side", { side });
}

/** What the page on screen is about (a women's piece), null when it is for either side. */
let about: Side | null = null;
let last: { state: WomenState; path: string; said: string | null } | null = null;

/** Puts the page in its side's colours after a move inside the store, as the script did on the first load. */
export function settleSide(state: WomenState, path: string, said: string | null): void {
  last = { state, path, said };
  const sees = state === "everyone" || (state === "team" && cookieHas(`${TEAM_SIDE_COOKIE}=1`));
  root().toggleAttribute("data-women", sees);
  if (!sees) return root().removeAttribute("data-side");
  const own = sideOfAddress(path, said);
  if (own) countSide(own);
  show(own ?? about ?? noted());
}

/** Said by a page about one side while it is open. */
export function sayPageSide(side: Side): () => void {
  about = side;
  if (last) settleSide(last.state, last.path, last.said);
  return () => {
    about = null;
  };
}

/** The turn on screen: a second quick tap skips the first one, which must not end the second's. */
let turning: ViewTransition | null = null;
/** The side a turn is about to show: the browser takes its picture of the old one first, and another tap may come before. */
let going: Side | null = null;
/** While it turns the browser shows pictures of the page, so a tap lands on <html> alone: it ends the turn and goes to what is under the finger. */
function tapThrough(e: MouseEvent): void {
  if (e.target !== root()) return;
  turning?.skipTransition();
  document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("a, button")?.click();
}
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The switch: keeps the choice, and opens the other side's colours out of the button that was tapped. The page itself
 * follows by its own link, so the answer to the tap never waits for the network.
 */
export function chooseSide(side: Side, from: DOMRect): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${SIDE_KEY}=${side}; Path=/; Max-Age=${SIDE_DAYS * 86_400}; SameSite=Lax${secure}`;
  if (side === (going ?? sideNow())) return;
  going = side;
  const change = () => {
    if (going === side) going = null;
    flushSync(() => show(side));
  };
  if (typeof document.startViewTransition !== "function" || still()) return change();
  const [x, y] = [from.left + from.width / 2, from.top + from.height / 2];
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root().setAttribute("data-turning", "");
  document.addEventListener("click", tapThrough); // the same one each time, so it is only ever there once
  const turn = (turning = document.startViewTransition(change));
  turn.ready
    .then(() =>
      root().animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
        { duration: 760, easing: "cubic-bezier(0.77, 0, 0.175, 1)", pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => {}); // the next page arrived first and took over
  void turn.finished.catch(() => {}).then(() => turning === turn && root().removeAttribute("data-turning"));
}
