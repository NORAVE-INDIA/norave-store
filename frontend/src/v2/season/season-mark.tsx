"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { lookAt, nextChange, PLACES, type Season, seasonFor } from "@/lib/season";
import { showLook } from "@/lib/season-look";
import { sideNow, useSide } from "@/lib/side/side-store";
import { setEvening } from "@/lib/theme/theme-store";

import { CardLight } from "./card-light";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Pages are kept for up to an hour, so this close to a change the page's own time is not enough. */
const NEAR = 2 * HOUR;
/** The longest a browser timer can wait is about 24 days. */
const LONGEST = 20 * 24 * HOUR;

/** Checkout and payment are never lit: Pay and Continue are the same buttons as everywhere else. */
const PLAIN = /^(\/v2)?\/checkout(\/|$)/;

/** What is lit on a page: the look, each place, and "quiet" (lib/season-look.ts). */
export function glowOn(path: string, look: ReturnType<typeof lookAt>, { where, strength }: Pick<Season, "where" | "strength">): string {
  if (look === "off" || PLAIN.test(path)) return "";
  return [look, ...PLACES.filter((p) => where[p]), ...(strength === "quiet" ? ["quiet"] : [])].join(" ");
}

/**
 * Marks the page with the season's look, which everything festive reads, and with nothing on the everyday store. By
 * dates it changes by itself on the minute: an hour ahead it asks the server for the time and waits from there. The
 * words, the window, the lights and the evening theme follow what it says here, so everything changes together. Her side
 * lights in her own way (v2/women/season, styles/season.css), or not at all when Mission Control keeps the season off it.
 */
export function SeasonMark({ season }: { season: Season }) {
  const [now, setNow] = useState(season.at);

  useEffect(() => {
    if (nextChange(season, season.at) === null) return;
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    // The server's time when last known, and this device's clock then: only what passed since is taken from the device.
    let known = season.at;
    let since = Date.now();

    const ask = async () => {
      clearTimeout(timer);
      try {
        const res = await fetch("/api/time", { cache: "no-store" });
        const { now: at } = (await res.json()) as { now?: unknown };
        if (!res.ok || typeof at !== "number") throw new Error("no time");
        if (!gone) settle(at);
      } catch {
        clearTimeout(timer); // another check may have set it meanwhile
        if (!gone) timer = setTimeout(ask, MINUTE);
      }
    };
    const settle = (at: number) => {
      known = at;
      since = Date.now();
      setNow(at);
      wait(HOUR);
    };
    /** Waits for the next change, asking the time first when it is further away than `close`. */
    const wait = (close: number) => {
      clearTimeout(timer);
      const next = nextChange(season, known);
      if (next === null) return;
      const left = next - known;
      // A timer held up by a sleeping phone says how late it is, by the device's own count.
      if (left <= close) timer = setTimeout(() => settle(Math.max(next, known + Date.now() - since)), left);
      else timer = setTimeout(ask, Math.min(left - HOUR, LONGEST));
    };
    // A phone's timers stop while it sleeps.
    const wake = () => {
      const next = nextChange(season, known);
      if (document.visibilityState === "visible" && next !== null && known + (Date.now() - since) > next - HOUR) void ask();
    };

    const first = nextChange(season, season.at);
    if (first !== null && first - season.at <= NEAR) void ask();
    else wait(0);
    document.addEventListener("visibilitychange", wake);
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [season]);

  // The later of the two: a page kept from before a change never brings the old look back.
  const at = Math.max(now, season.at);
  const side = useSide();
  const look = lookAt(seasonFor(season, side), at);
  const lit = glowOn(usePathname() ?? "/", look, season);
  // The page starts as the men's in React and turns a moment later; until then nothing is said for her.
  useEffect(() => {
    if (sideNow() === side) showLook(look, lit, at);
  }, [side, look, lit, at]);
  useEffect(() => () => showLook(null), []);
  const evening = season.evening && look !== "off";
  useEffect(() => {
    if (sideNow() === side) setEvening(evening);
  }, [side, evening]);

  return look === "off" ? null : (
    <>
      <span hidden data-season={look} />
      <CardLight />
    </>
  );
}
