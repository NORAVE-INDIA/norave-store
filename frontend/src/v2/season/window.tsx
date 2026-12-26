"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { HatHero } from "@/components/brand/hat-hero";
import { lookAt, type Season, type SeasonLook } from "@/lib/season";
import { useFestiveLights } from "@/lib/season-lights";
import { useSeasonLook } from "@/lib/season-look";
import type { ResolvedTheme } from "@/lib/theme/theme";
import { useResolvedTheme } from "@/lib/theme/theme-store";
import { canDraw3D } from "@/lib/three/can-draw-3d";
import { useAfterPageLoad } from "@/lib/use-after-paint";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { HAT_BOX } from "../home/opening-skeleton";
import { duration, ease } from "../motion";
import { type LedgePiece, LedgePieceLink } from "./ledge-piece";
import type { WindowScene } from "./window-scene";

/**
 * The still pictures, taken from the 3D itself and named by scripts/season-stills.mjs. The page's own styles pick the
 * one for the theme and the screen, so it is there with the first paint and only that one is downloaded.
 */
const STILL = "bg-[image:var(--day-phone)] md:bg-[image:var(--day-computer)] dark:bg-[image:var(--night-phone)] dark:md:bg-[image:var(--night-computer)]";
function stills(look: SeasonLook, strength: Season["strength"], hat: boolean) {
  const url = (theme: ResolvedTheme, screen: "phone" | "computer") =>
    `url(/brand/season/${look.replace("_", "-")}-${theme}${strength === "quiet" ? "-quiet" : ""}${hat ? "" : "-ledge"}-${screen}.webp)`;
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
                <Lit key={stands ? "piece" : "hat"} look={lit} strength={season.strength} hat={!stands} />
              </m.div>
            ) : null}
          </AnimatePresence>
        </div>
        {children}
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
function Lit({ look, strength, hat }: { look: SeasonLook; strength: Season["strength"]; hat: boolean }) {
  const theme = useResolvedTheme();
  const phone = !useWide();
  const reduced = useReducedMotion();
  const time = useAfterPageLoad();
  const [tired, setTired] = useState(false);
  // Which scene covers the picture now. A new theme or a turned phone brings its own picture back first.
  const [covered, setCovered] = useState<string | null>(null);
  const scene = `${theme}-${phone}`;
  const moves = time && !tired && strength === "full" && !reduced && !savesData() && !onceStill() && canDraw3D();

  return (
    <>
      <m.div
        initial={{ opacity: 1 }} // never false: a page that comes back from out of sight would then skip this change
        animate={{ opacity: moves && covered === scene ? 0 : 1 }}
        transition={{ duration: 0.3, ease: ease.out }}
        className={cn("absolute inset-0 bg-cover bg-center", STILL)}
        style={stills(look, strength, hat)} // picture addresses, handed to the classes above
      />
      <AnimatePresence>
        {moves ? (
          <Moving
            key={scene}
            look={look}
            theme={theme}
            phone={phone}
            hat={hat}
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

/** Phones asked to use less data keep the picture. */
const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

type MovingProps = { look: SeasonLook; theme: ResolvedTheme; phone: boolean; hat: boolean; onCover: () => void; /** the drawing is gone, for good or because the page is out of sight */ onGone: () => void; onTired: () => void };

/** The 3D window. It fades in over the picture showing the very same moment, then starts to move. */
function Moving({ look, theme, phone, hat, onCover, onGone, onTired }: MovingProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<WindowScene | null>(null);
  const [ready, setReady] = useState(false);
  const tell = useRef({ onGone, onTired });
  useEffect(() => {
    tell.current = { onGone, onTired };
  });

  useEffect(() => {
    let gone = false;
    const stop = () => {
      if (!gone) tell.current.onTired();
    };
    import("./window-scene")
      .then(({ createWindow }) => {
        if (gone || !host.current) return null;
        return createWindow(host.current, { look, theme, phone, quiet: false, hat, onReady: () => !gone && setReady(true), onGiveUp: stop });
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
      tell.current.onGone();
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
      }}
    />
  );
}
