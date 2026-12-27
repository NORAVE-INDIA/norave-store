"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { preload } from "react-dom";

import { HatHero } from "@/components/brand/hat-hero";
import { track } from "@/lib/analytics/track";
import { lookAt, type Season, type SeasonLook } from "@/lib/season";
import { useFestiveLights } from "@/lib/season-lights";
import { lookSince, useSeasonLook } from "@/lib/season-look";
import type { ResolvedTheme } from "@/lib/theme/theme";
import { useResolvedTheme } from "@/lib/theme/theme-store";
import { canDraw3D } from "@/lib/three/can-draw-3d";
import { useAfterPageLoad } from "@/lib/use-after-paint";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { HAT_BOX } from "../home/opening-skeleton";
import { duration, ease } from "../motion";
import { type LedgePiece, LedgePieceLink } from "./ledge-piece";
import { HeldLook } from "./season-switch";
import type { WindowScene } from "./window-scene";
import type { Turn } from "./window-turn";

/**
 * The still pictures, taken from the 3D itself and named by scripts/season-stills.mjs. The page's own styles pick the
 * one for the theme and the screen, so it is there with the first paint and only that one is downloaded.
 */
const STILL = "bg-[image:var(--day-phone)] md:bg-[image:var(--day-computer)] dark:bg-[image:var(--night-phone)] dark:md:bg-[image:var(--night-computer)]";
const still = (look: SeasonLook, strength: Season["strength"], hat: boolean, theme: ResolvedTheme, screen: "phone" | "computer") =>
  `/brand/season/${look.replace("_", "-")}-${theme}${strength === "quiet" ? "-quiet" : ""}${hat ? "" : "-ledge"}-${screen}.webp`;
function stills(look: SeasonLook, strength: Season["strength"], hat: boolean) {
  const url = (theme: ResolvedTheme, screen: "phone" | "computer") => `url(${still(look, strength, hat, theme, screen)})`;
  return { "--day-phone": url("light", "phone"), "--day-computer": url("light", "computer"), "--night-phone": url("dark", "phone"), "--night-computer": url("dark", "computer") } as CSSProperties;
}

/** Remembered for the visit once this device could not keep up, so it is not asked to try again on every page. */
const STILL_KEY = "norave-window-still";
const onceStill = () => {
  try {
    return window.sessionStorage.getItem(STILL_KEY) === "1";
  } catch {
    return false; // Storage can be blocked; the window then simply tries again.
  }
};

/** The short turn a later visitor sees is remembered here, by the year it was for, so it plays once (W5). */
const TURN_KEY = "norave-new-year";
/** A preview from Mission Control plays it every time and leaves nothing behind. */
const isPreview = () => window.location.pathname === "/preview";
const sawTurn = (year: string) => {
  if (isPreview()) return false;
  try {
    return window.localStorage.getItem(TURN_KEY) === year;
  } catch {
    return true; // Nothing to remember with: better never than on every visit.
  }
};
const markTurn = (year: string) => {
  if (isPreview()) return;
  try {
    window.localStorage.setItem(TURN_KEY, year);
  } catch {
    // It plays again next visit, nothing lost.
  }
};

/** Phones asked to use less data keep the picture. */
const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
/** Whether this window may move at all: Full strength, a shopper who allows movement, a device that can draw it. */
const canMove = (strength: Season["strength"], reduced: boolean | null) => strength === "full" && !reduced && !savesData() && !onceStill() && canDraw3D();

/** How long after the year turned a page still counts as here for it: a page kept for an hour, or a phone that slept, does not. */
const HERE = 60_000;
/** Whether the look on show changed just now, by the dates, in front of someone. */
const justTurned = (season: Season) => {
  const from = season.runs.find((r) => r.look === "new_year")?.from;
  return from !== undefined && lookSince() - from < HERE && document.visibilityState === "visible";
};

/**
 * Names the night picture at the top of the page. Left to the styles it is asked for after them, behind all the code,
 * and on a slow phone it came at 5.8 seconds instead of 1.5 (27 Dec 2026).
 * shortcut: only the night one, which every new visitor opens in; someone who picked the light theme fetches it for
 * nothing. Name theirs too if the page ever knows the shopper's theme on the server.
 */
function nameNight(look: SeasonLook, strength: Season["strength"], hat: boolean) {
  for (const [screen, media] of [["phone", "(width < 48rem)"], ["computer", "(width >= 48rem)"]] as const)
    preload(still(look, strength, hat, "dark", screen), { as: "image", fetchPriority: "high", media });
}

const never = () => () => {};
const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

/** The look whose window is lit now, or null: the everyday store, or a shopper who switched the lights off. */
function useLit(season: Season): SeasonLook | null {
  const look = useSeasonLook(lookAt(season, season.at));
  const on = useFestiveLights();
  return look !== "off" && on ? look : null;
}

/** The window's place: up to the top of the page and gone before the rail. The piece on the ledge shares it. */
const FRAME = "pointer-events-none absolute inset-x-0 -top-28 h-[43.75rem] sm:h-[58rem] md:-top-30 md:h-[min(56.25rem,100svh,62.5vw)] print:hidden";
/** Until this script runs, the mark on <html> keeps the window away from a shopper who switched the lights off. */
const UNTIL_READY = "[[data-lights=off]_&]:hidden";
/** By day the warm light sits behind the small grey words, so they take a darker ink while it shows. */
const DAY_INK = "not-dark:[--muted-foreground:color-mix(in_srgb,var(--foreground)_78%,var(--background))]";
const COMES = { duration: 0.7, ease: ease.out };
const LEAVES = { duration: 0.35, ease: ease.inOut };

type WindowProps = { season: Season; /** the piece from the store on the ledge; without one the house hat stands there */ piece?: LedgePiece | null; children: ReactNode };

/** The home page's opening with the season's lit window behind it. */
export function SeasonWindow({ season, piece, children }: WindowProps) {
  const lit = useLit(season);
  const hydrated = useHydrated();
  const [broken, setBroken] = useState(false);
  const stands = piece && !broken ? piece : null;
  if (typeof window === "undefined" && lit && season.evening) nameNight(lit, season.strength, !stands);
  const reduced = useReducedMotion();
  // Midnight (W5): for someone here as Christmas turns to the New Year, the new window arrives by turning, and the
  // opening's words wait for its lights. Anyone whose window cannot move keeps the plain change.
  const [was, setWas] = useState(lit);
  const [midnight, setMidnight] = useState(false);
  const [held, setHeld] = useState(false);
  if (lit !== was) {
    setWas(lit);
    const turns = was === "christmas" && lit === "new_year" && season.midnight.on && justTurned(season) && canMove(season.strength, reduced);
    setMidnight(turns);
    setHeld(turns);
  }
  const letGo = useCallback(() => setHeld(false), []);
  // The year the short turn is remembered by: the New Year's first moment, or the look put on by hand.
  // shortcut: a look put on by hand is remembered for good on a device, so its short turn never plays a second year; dates do.
  const year = season.midnight.on ? String(season.runs.find((r) => r.look === "new_year")?.from ?? "hand") : null;
  return (
    <LazyMotion features={domAnimation}>
      <div className={cn("relative isolate overflow-x-clip", lit && DAY_INK)}>
        <div aria-hidden className={cn(FRAME, "-z-10 [mask-image:linear-gradient(#000_82%,transparent)]")}>
          <AnimatePresence initial={false}>
            {lit ? (
              <m.div
                key={lit}
                className={cn("absolute inset-0", !hydrated && UNTIL_READY)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: COMES }}
                exit={{ opacity: 0, transition: LEAVES }}
              >
                <Lit key={stands ? "piece" : "hat"} look={lit} strength={season.strength} hat={!stands} midnight={midnight && lit === "new_year"} year={year} onWords={letGo} />
              </m.div>
            ) : null}
          </AnimatePresence>
        </div>
        <HeldLook value={held ? "christmas" : null}>{children}</HeldLook>
        <AnimatePresence initial={false}>
          {lit && stands ? (
            <m.div
              key="piece"
              className={cn(FRAME, "[container-type:size]", !hydrated && UNTIL_READY)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: COMES }}
              exit={{ opacity: 0, transition: LEAVES }}
            >
              <LedgePieceLink piece={stands} onBroken={() => setBroken(true)} />
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>
    </LazyMotion>
  );
}

/** The hat's place beside the words: empty while the window is lit, with the hat or a piece on its ledge, the everyday hat when it is not lit. */
export function SeasonHat({ season }: { season: Season }) {
  const lit = useLit(season);
  // It fades in only where it takes over from a lit window; a page that opens without one shows it as every day.
  const [follows, setFollows] = useState(false);
  if (lit && !follows) setFollows(true);
  return (
    <LazyMotion features={domAnimation}>
      <div className={HAT_BOX}>
        {/* No initial={false} here: it would reach into the hat's own drawing and hold its travelling light still. */}
        <AnimatePresence>
          {lit ? null : (
            <m.div key="hat" className="size-full" initial={follows ? { opacity: 0 } : false} animate={{ opacity: 1, transition: { duration: duration.sheetIn, ease: ease.out } }} exit={{ opacity: 0, transition: { duration: duration.sheetOut, ease: ease.inOut } }}>
              <HatHero className="size-full" />
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </LazyMotion>
  );
}

/** One look's window: its still picture at once, then the 3D over it where the device and the shopper allow movement. */
type LitProps = {
  look: SeasonLook;
  strength: Season["strength"];
  hat: boolean;
  /** This window arrives as the year turns, for someone here to see it. */
  midnight: boolean;
  /** What the short turn is remembered by, or null with the midnight switch off. */
  year: string | null;
  /** The opening's words need not wait any longer. */
  onWords: () => void;
};

function Lit({ look, strength, hat, midnight, year, onWords }: LitProps) {
  const theme = useResolvedTheme();
  const phone = !useWide();
  const reduced = useReducedMotion();
  const time = useAfterPageLoad();
  const [tired, setTired] = useState(false);
  // Which scene covers the picture now. A new theme or a turned phone brings its own picture back first.
  const [covered, setCovered] = useState<string | null>(null);
  const scene = `${theme}-${phone}`;
  // Midnight waits for nothing: its page loaded long ago.
  const moves = (time || midnight) && !tired && canMove(strength, reduced);
  // Once a turn has begun it is never begun again, whatever makes the scene anew (a new theme, a turned phone).
  const [turned, setTurned] = useState(false);
  const turn: Turn | null = turned ? null : midnight ? "midnight" : year && look === "new_year" && theme === "dark" ? "wave" : null;
  // Until the turning scene covers it, the picture under it is still the Christmas window it opens as.
  const shows = midnight && !turned && moves ? "christmas" : look;
  useEffect(() => {
    if (midnight && !moves) onWords();
  }, [midnight, moves, onWords]);

  return (
    <>
      {/* Keyed by its look, so a midnight cut short before it showed fades the New Year's picture in over the old one. */}
      <AnimatePresence>
        <m.div
          key={shows}
          initial={{ opacity: midnight && shows === look ? 0 : 1 }} // never false: a page that comes back from out of sight would then skip this change
          animate={{ opacity: moves && covered === scene ? 0 : 1 }}
          exit={{ opacity: 0, transition: { duration: 0.3, delay: 0.3 } }}
          transition={{ duration: 0.3, ease: ease.out }}
          className={cn("absolute inset-0 bg-cover bg-center", STILL)}
          style={stills(shows, strength, hat)} // picture addresses, handed to the classes above
        />
      </AnimatePresence>
      <AnimatePresence>
        {moves ? (
          <Moving
            key={scene}
            look={look}
            theme={theme}
            phone={phone}
            hat={hat}
            turn={turn}
            year={year}
            onTurned={() => {
              setTurned(true);
              if (year) markTurn(year);
            }}
            onWords={onWords}
            onCover={() => setCovered(scene)}
            onGone={() => setCovered((now) => (now === scene ? null : now))}
            onTired={() => {
              setTired(true);
              try {
                window.sessionStorage.setItem(STILL_KEY, "1");
              } catch {
                // Nothing to remember with, nothing lost.
              }
            }}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}

type MovingProps = {
  look: SeasonLook;
  theme: ResolvedTheme;
  phone: boolean;
  hat: boolean;
  /** How this scene arrives (W5), read once as it is made. */
  turn: Turn | null;
  year: string | null;
  /** Its turn has begun, in front of the shopper. */
  onTurned: () => void;
  onWords: () => void;
  onCover: () => void;
  /** the drawing is gone, for good or because the page is out of sight */
  onGone: () => void;
  onTired: () => void;
};

/** The 3D window. It fades in over the picture showing the very same moment, then starts to move. */
function Moving({ look, theme, phone, hat, turn, year, onTurned, onWords, onCover, onGone, onTired }: MovingProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<WindowScene | null>(null);
  const [ready, setReady] = useState(false);
  const tell = useRef({ onGone, onTired, onWords, turn, year });
  useEffect(() => {
    tell.current = { onGone, onTired, onWords, turn, year };
  });
  /** The turn the scene on show was made with, until it has begun, and whether the opening's words still wait for it. */
  const turns = useRef<Turn | null>(null);
  const waits = useRef(false);

  useEffect(() => {
    let gone = false;
    const stop = () => {
      if (!gone) tell.current.onTired();
    };
    const words = () => {
      if (!waits.current) return;
      waits.current = false;
      tell.current.onWords();
    };
    // Counted for the season's result in Mission Control (W6): the moment itself, not a later visitor's short wave.
    const over = (early: boolean) => {
      if (arrives === "midnight") track("midnight", { step: early ? "skipped" : "seen" });
    };
    // The short turn plays once for each device and year.
    const arrives = tell.current.turn === "wave" && sawTurn(tell.current.year ?? "") ? null : tell.current.turn;
    import("./window-scene")
      .then(({ createWindow }) => {
        if (gone || !host.current) return null;
        turns.current = arrives;
        waits.current = arrives === "midnight";
        return createWindow(host.current, { look, theme, phone, quiet: false, hat, turn: arrives, onRise: words, onEnd: over, onReady: () => !gone && setReady(true), onGiveUp: stop });
      })
      .then((made) => {
        if (gone) made?.dispose();
        else scene.current = made;
      })
      .catch(stop);
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
      // A page kept for Back runs this and comes back with its state: the picture must stand there again meanwhile.
      setReady(false);
      turns.current = null;
      tell.current.onGone();
      words(); // a turn cut short never leaves the old words behind
    };
  }, [look, theme, phone, hat]);

  return (
    <m.div
      ref={host}
      className="absolute inset-0"
      initial={{ opacity: 0 }}
      animate={{ opacity: ready ? 1 : 0 }}
      exit={{ opacity: 0, transition: { duration: duration.sheetOut, ease: ease.inOut } }}
      transition={{ duration: 0.5, ease: ease.out }}
      onAnimationComplete={() => {
        if (!ready) return;
        onCover();
        scene.current?.play();
        if (turns.current) onTurned();
        turns.current = null;
      }}
    />
  );
}
