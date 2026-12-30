"use client";

import { animate, type AnimationPlaybackControls, useInView, useReducedMotion } from "motion/react";
import { ArrowRight, Pause, Play } from "lucide-react";
import Link from "next/link";
import { type FocusEvent, type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ChangingPhoto } from "@/components/shared/changing-photo";
import { PieceNote } from "@/features/products/piece-note";
import { stockToShow } from "@/features/products/stock-label";
import type { ProductImage as ProductImageData, SellState, Stock } from "@/lib/api/products";
import { ownCopy } from "@/lib/media-url";
import { FULL_WIDTH } from "@/lib/photo-sizes";
import { cn } from "@/lib/utils";

import { Price } from "../kit/price";
import { LABEL, ROUND } from "../look";
import { CARD_HEIGHT } from "./opening-skeleton";

/** One piece in the reel, ready to draw. */
export type StoryPiece = {
  slug: string;
  name: string;
  image: ProductImageData;
  price_paise: number;
  mrp_paise: number | null;
  /** What the piece's note is drawn from: its stock, selling state and a live offer's end. */
  stock: Stock;
  sell_state: SellState;
  offer_ends_at?: string | null;
  /** The button's words, Mission Control's or the store's own. */
  button: string;
};

/** Seconds each story stays before the next, as in design 5. */
const STORY = 5.5;
const SIZES = `(min-width: 768px) 28rem, ${FULL_WIDTH}`;

/** One story's words over the photo: its stock word, name, price and button. Only the shown one can be reached. */
function Slide({ piece, shown, index, count }: { piece: StoryPiece; shown: boolean; index: number; count: number }) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={`${index + 1} of ${count}`}
      aria-hidden={!shown}
      inert={!shown}
      className={cn("absolute inset-0 transition-opacity duration-300 ease-out", shown ? "opacity-100" : "opacity-0")}
    >
      <div className="pointer-events-none absolute inset-x-5 bottom-5 z-20 grid justify-items-start gap-2">
        <PieceNote stock={stockToShow(piece.sell_state, piece.stock)} offerEndsAt={piece.offer_ends_at} sellState={piece.sell_state} className={LABEL} />
        <h2 className="font-luxe font-light text-[clamp(1.9rem,7vw,2.6rem)] leading-none text-balance">{piece.name}</h2>
        <Price paise={piece.price_paise} mrp={piece.mrp_paise} onPhoto className="text-[0.95rem]" />
        <Link
          href={`/products/${piece.slug}`}
          className="pointer-events-auto mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-current/18 px-5 text-sm font-medium outline-none backdrop-blur-md transition-transform duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-current"
        >
          {piece.button}
          <ArrowRight aria-hidden strokeWidth={1.75} className="size-4" />
        </Link>
      </div>
    </div>
  );
}

/**
 * The new store's opening (Phase 19d, design 5): the Featured pieces as stories in a tall rounded card. Each bar fills
 * with time and hands over to the next, whose photo burns through it; tap the right of the photo for the next, the left for the one before, hold to
 * pause, the arrow keys move too, and a pause button stops it for good (a reel that moves by itself needs one). It
 * rests while it is off the screen, and with reduced motion it never moves by itself.
 */
export function StoryReel({ pieces, label, className }: { pieces: StoryPiece[]; label: string; className?: string }) {
  const root = useRef<HTMLElement>(null);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const run = useRef<AnimationPlaybackControls | null>(null);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [keyed, setKeyed] = useState(false);
  const refocus = useRef(false);
  const reduce = useReducedMotion() ?? false;
  const inView = useInView(root, { amount: 0.4 });
  const count = pieces.length;
  const moving = count > 1 && !reduce;
  // A keyboard user inside the reel stops it, so the link they are on never slips away (a tap does not).
  const stopped = !moving || paused || held || keyed || !inView;
  const stoppedNow = useRef(stopped);

  const photo = useMemo(() => ({ ...pieces[at].image, alt: pieces[at].image.alt || pieces[at].name }), [pieces, at]);
  // The next story's small copy is here before the bar is full, so its change opens on the photo itself.
  useEffect(() => {
    if (inView && count > 1) new Image().src = ownCopy(pieces[(at + 1) % count].image);
  }, [at, count, inView, pieces]);

  const go = useCallback((k: number) => setAt((k + count) % count), [count]);

  // Declared before the bar's own effect, so a new story reads whether to wait.
  useEffect(() => {
    stoppedNow.current = stopped;
    if (stopped) run.current?.pause();
    else run.current?.play();
  }, [stopped]);

  // The bars before this story are full, the ones after empty; this one fills with time, then the next story starts.
  useEffect(() => {
    // Through Motion, not style: Motion keeps each bar's value and would write a stopped one back on the next frame.
    bars.current.forEach((b, j) => {
      if (b && (j !== at || !moving)) animate(b, { scaleX: j <= at ? 1 : 0 }, { duration: 0 });
    });
    const bar = bars.current[at];
    if (!bar || !moving) return;
    const a = animate(bar, { scaleX: [0, 1] }, { duration: STORY, ease: "linear", onComplete: () => go(at + 1) });
    run.current = a;
    if (stoppedNow.current) a.pause();
    return () => a.stop();
  }, [at, go, moving]);

  // The arrow keys from a story's link: its story is about to go inert, so the new story's link takes the focus.
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    root.current?.querySelector<HTMLElement>('[aria-roledescription="slide"]:not([inert]) a')?.focus();
  }, [at]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") go(at + 1);
    else if (e.key === "ArrowLeft") go(at - 1);
    else return;
    e.preventDefault();
    refocus.current = e.target instanceof HTMLAnchorElement;
  };
  const hold = (on: boolean) => () => setHeld(on);
  const onFocus = (e: FocusEvent) => setKeyed(e.target.matches(":focus-visible"));
  const onBlur = (e: FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setKeyed(false);
  };

  return (
    <section ref={root} aria-roledescription="carousel" aria-label={label} onKeyDown={onKey} onFocus={onFocus} onBlur={onBlur} className={cn("relative", className)}>
      <div
        onPointerDown={hold(true)}
        onPointerUp={hold(false)}
        onPointerLeave={hold(false)}
        onPointerCancel={hold(false)}
        // Words and marks on the photo are always light (on-photo), in both themes.
        className={cn(CARD_HEIGHT, "season-halo on-photo relative isolate touch-pan-y overflow-hidden rounded-card bg-surface shadow-lift select-none")}
      >
        <ChangingPhoto image={photo} sizes={SIZES} priority className="size-full object-cover" />
        <div aria-hidden className="photo-scrim absolute inset-x-0 bottom-0 h-3/5" />
        {count > 1 ? <div aria-hidden className="photo-scrim pointer-events-none absolute inset-x-0 top-0 z-20 h-24 rotate-180" /> : null}
        {count > 1 ? (
          <div aria-hidden className="absolute inset-x-3 top-3 z-30 flex gap-1">
            {pieces.map((p, j) => (
              <span key={p.slug} className="h-[3px] flex-1 overflow-hidden rounded-full bg-current/35">
                <span
                  ref={(el) => {
                    bars.current[j] = el;
                  }}
                  // Empty until the effect runs; transform, not Tailwind's scale-x-0, which sets `scale` and would multiply it.
                  className="block h-full origin-left [transform:scaleX(0)] bg-current"
                />
              </span>
            ))}
          </div>
        ) : null}
        <div aria-live={stopped ? "polite" : "off"}>
          {pieces.map((p, j) => (
            <Slide key={p.slug} piece={p} shown={j === at} index={j} count={count} />
          ))}
        </div>
        {count > 1 ? (
          <>
            {/* Under the words: the left third goes back, the rest goes on, like stories on a phone. Their spoken names
                are fixed control words, like the old store's "Open menu", not Mission Control copy. */}
            <button type="button" aria-label="Previous piece" onClick={() => go(at - 1)} className="absolute inset-y-0 left-0 z-10 w-1/3 outline-none focus-visible:bg-current/10" />
            <button type="button" aria-label="Next piece" onClick={() => go(at + 1)} className="absolute inset-y-0 right-0 z-10 w-2/3 outline-none focus-visible:bg-current/10" />
          </>
        ) : null}
        {moving ? (
          <button
            type="button"
            aria-label={paused ? "Play the stories" : "Pause the stories"}
            onClick={() => setPaused((p) => !p)}
            className={cn(ROUND, "absolute top-6 right-3 z-30 size-11 border-current/25 bg-current/15 text-current focus-visible:ring-current")}
          >
            {paused ? <Play aria-hidden strokeWidth={1.75} className="size-4" /> : <Pause aria-hidden strokeWidth={1.75} className="size-4" />}
          </button>
        ) : null}
      </div>
    </section>
  );
}
