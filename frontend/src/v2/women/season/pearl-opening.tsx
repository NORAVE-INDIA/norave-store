"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";

import { track } from "@/lib/analytics/track";
import { lookAt, type Season, type SeasonLook } from "@/lib/season";
import { useSeasonLook } from "@/lib/season-look";
import type { ResolvedTheme } from "@/lib/theme/theme";
import { useResolvedTheme } from "@/lib/theme/theme-store";
import { useAfterPageLoad } from "@/lib/use-after-paint";
import { cn } from "@/lib/utils";
import { duration, ease } from "@/v2/motion";
import { justTurned, savesData } from "@/v2/season/moves";
import { HeldLook } from "@/v2/season/season-switch";

import type { PearlScene } from "./pearl-scene";

/** This device could not keep up. Forgotten when the page is loaded anew: a computer that was only busy gets its pearls back. */
let slow = false;
/** Whether her pearls may move: Full strength, a shopper who allows movement, a device that keeps up. */
const canMove = (strength: Season["strength"], reduced: boolean | null) => strength === "full" && !reduced && !savesData() && !slow;

/**
 * Her front page's opening in season: strands of real pearls tied with satin bows hang from the top of the page, with
 * lit lamps, stars and cut glass on their ends. They come down and light as the page opens, sway when the page is
 * scrolled, and move like real ones: brushed by the mouse or a finger, held, pulled and let go, or thrown about when the
 * phone is shaken. At midnight the lamps go out one by one and come back champagne. It lies behind the hat and the words
 * and takes no room, so the page is the everyday one without it. Only words that stand alone in the middle come down a
 * little, clear of the strands across it.
 */
export function PearlOpening({ season, hat, children }: { season: Season; /** the hat stands beside the words */ hat: boolean; children: ReactNode }) {
  const look = useSeasonLook(lookAt(season, season.at));
  const lit = look === "off" ? null : look;
  const reduced = useReducedMotion();
  const theme = useResolvedTheme();
  const time = useAfterPageLoad();
  const area = useRef<HTMLDivElement>(null);
  // The words wait for the new lights only when the pearls are there to turn, in front of someone (as his window does).
  const [was, setWas] = useState(lit);
  const [midnight, setMidnight] = useState(false);
  const [held, setHeld] = useState(false);
  if (lit !== was) {
    setWas(lit);
    const turns = time && was === "christmas" && lit === "new_year" && season.midnight.on && justTurned(season) && canMove(season.strength, reduced);
    setMidnight(turns);
    setHeld(turns);
  }
  const letGo = useCallback(() => setHeld(false), []);
  // A device that cannot keep up gets the same pearls hanging still, faded in over the slow ones.
  const [tired, setTired] = useState(false);
  const giveUp = useCallback(() => {
    slow = true;
    setTired(true);
    setHeld(false);
  }, []);
  const still = time && (tired || !canMove(season.strength, reduced));
  return (
    <LazyMotion features={domAnimation}>
      <div ref={area} className="relative isolate overflow-x-clip">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -bottom-10 -z-10 [mask-image:linear-gradient(#000_84%,transparent)] print:hidden">
          <AnimatePresence>
            {lit && time ? (
              // A new theme hangs them afresh over the old ones. Pearls that hold still cannot turn, so a new look fades in too.
              <Pearls key={still ? `${theme}-${lit}` : theme} area={area} look={lit} theme={theme} hat={hat} still={still} midnight={midnight} onWords={letGo} onTired={giveUp} />
            ) : null}
          </AnimatePresence>
        </div>
        <div className={cn("transition-[padding] duration-700 ease-move motion-reduce:transition-none", lit && !hat && "pt-20 md:pt-40")}>
          <HeldLook value={held ? "christmas" : null}>{children}</HeldLook>
        </div>
      </div>
    </LazyMotion>
  );
}

type PearlsProps = { area: RefObject<HTMLDivElement | null>; look: SeasonLook; theme: ResolvedTheme; hat: boolean; still: boolean; /** the look on show came as the year turned, in front of someone */ midnight: boolean; onWords: () => void; onTired: () => void };

function Pearls({ area, look, theme, hat, still, midnight, onWords, onTired }: PearlsProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<PearlScene | null>(null);
  const [ready, setReady] = useState(false);
  const now = useRef({ look, midnight, onWords });

  useEffect(() => {
    const before = now.current.look;
    now.current = { look, midnight, onWords };
    if (before === look) return;
    if (!midnight) scene.current?.turn(look);
    else if (scene.current) scene.current.turn(look, { onRise: onWords, onEnd: (early) => track("midnight", { step: early ? "skipped" : "seen" }) });
    else onWords(); // the pearls are not there yet, or never will be: nobody waits for them
  }, [look, midnight, onWords]);

  useEffect(() => {
    let gone = false;
    import("./pearl-scene")
      .then(({ createPearls }) => {
        if (gone || !host.current || !area.current) return null;
        const { look: opens } = now.current;
        return createPearls(host.current, { area: area.current, look: opens, theme, hat, still, onReady: () => !gone && setReady(true), onGiveUp: onTired }).then((made) => {
          if (gone) made.dispose();
          else {
            scene.current = made;
            // The look may have changed while the pictures came.
            if (now.current.look !== opens) made.turn(now.current.look);
          }
        });
      })
      .catch(() => {}); // Without its pictures the opening is the everyday one.
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
      setReady(false);
    };
  }, [area, theme, hat, still, onTired]);

  return (
    <m.div
      ref={host}
      className="absolute inset-0"
      initial={{ opacity: 0 }}
      animate={{ opacity: ready ? 1 : 0, transition: { duration: still ? 0.7 : duration.sheetIn, ease: ease.out } }}
      exit={{ opacity: 0, transition: { duration: 0.35, ease: ease.inOut } }}
    />
  );
}
