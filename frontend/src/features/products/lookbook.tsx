"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { AnimatePresence, domMax, LazyMotion, m, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { productSlugHere, track } from "@/lib/analytics/track";
import type { Look, LookPiece } from "@/lib/api/products";
import { formatPrice, piecePrice } from "@/lib/format/price";
import { duration, ease } from "@/lib/motion";
import { FULL_WIDTH } from "@/lib/photo-sizes";
import { cn } from "@/lib/utils";

import { LookPin } from "./look-pin";

/** How many looks are kept on the stage around the active one (only the one just passed is seen). */
const WINDOW = 2;
const STAGE_SIZES = `(min-width: 1024px) 50vw, ${FULL_WIDTH}`;
const PIECE_SIZES = "(min-width: 1024px) 12vw, 40vw";
const SWIPE = 48;

/** The runway's dress: the new store passes its own frame, labels, corners and buttons; the behaviour stays one. */
export type LookbookDress = {
  /** The section around the runway. The new store also makes ink its foreground here (V2_INK), for the pins and the look number. */
  frame: string;
  /** The small spaced words: the headings, the piece names and "Shop the look" (a size here replaces today's). */
  label: string;
  /** Added to the stage the models stand on (its corners). */
  stage: string;
  /** The previous and next buttons. */
  arrow: string;
  /** Added to each piece's photo (its corners). */
  piece: string;
  /** Added to the small card a pin opens (its corners). */
  pin: string;
};
const TODAY: LookbookDress = {
  frame: "container-page border-t border-border py-12 lg:py-20",
  label: "tracking-label font-normal uppercase",
  stage: "",
  arrow: "flex size-11 items-center justify-center border border-border text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-30",
  piece: "",
  pin: "",
};

/**
 * Where a look stands by its distance from the active one (owner's direction, 2026-11-15): the chosen look stands
 * in the middle, sharp; the look just passed stays a little to the left, smaller and fully blurred but still seen;
 * everything else is not on the stage, so the next look appears in place rather than sliding in from the side.
 */
function place(offset: number, still: boolean) {
  if (still) return { x: "0%", y: "0%", scale: 1, opacity: offset === 0 ? 1 : 0, filter: "blur(0px)" };
  if (offset === 0) return { x: "0%", y: "0%", scale: 1, opacity: 1, filter: "blur(0px)" };
  if (offset === -1) return { x: "-24%", y: "-3%", scale: 0.86, opacity: 0.55, filter: "blur(12px)" };
  // Not seen: the next look waits in the middle, unseen and a touch small, and rises into focus when chosen.
  return { x: offset < 0 ? "-30%" : "0%", y: "0%", scale: 0.94, opacity: 0, filter: "blur(12px)" };
}

type PieceProps = {
  piece: LookPiece;
  /** True while this piece's pin card is open on the model, from the list or from the pin itself. */
  marked: boolean;
  /** Pointing at or focusing the piece opens its pin card on the model; leaving closes it. */
  onMark: (on: boolean) => void;
};

function Piece({ piece, marked, onMark, corners, label }: PieceProps & { corners: string; label: string }) {
  return (
    <li className="w-36 shrink-0 snap-start lg:w-full">
      <Link
        href={`/products/${piece.slug}`}
        data-marked={marked || undefined}
        onPointerEnter={(e) => e.pointerType === "mouse" && onMark(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && onMark(false)}
        onFocus={() => onMark(true)}
        onBlur={() => onMark(false)}
        className={cn("group block transition-opacity duration-(--duration-base) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring", marked && "opacity-100")}
      >
        <div className={cn("aspect-[4/5] overflow-hidden bg-surface outline-offset-2 transition-[outline-color] duration-(--duration-base)", corners, marked ? "outline outline-1 outline-foreground" : "outline-transparent")}>
          {piece.image ? <ProductImage image={{ ...piece.image, alt: "" }} sizes={PIECE_SIZES} className="size-full object-cover transition-transform duration-(--duration-slow) ease-(--ease-soft) group-hover:scale-[1.03] motion-reduce:transition-none" /> : null}
        </div>
        <p className={cn("text-[0.65rem]", label, "mt-2 text-foreground underline-offset-4", marked && "underline")}>{piece.name}</p>
        <p className="text-sm text-muted-foreground">
          {piecePrice(piece.price_paise)}
          {piece.mrp_paise !== null && piece.mrp_paise > piece.price_paise ? <s className="ml-2 text-xs">{formatPrice(piece.mrp_paise)}</s> : null}
        </p>
      </Link>
    </li>
  );
}

/**
 * The runway lookbook: the chosen look stands in the middle and the next one appears in its place on a swipe, the
 * arrows or the arrow keys, while the look just passed stays a little to the left, blurred. The pieces worn in the
 * active look sit beside it with their prices; pointing at a piece opens its pin on the model and pointing at a
 * pin marks the piece. Nothing shows when there are no looks. `lead`: the runway opens the page, so the first look's
 * photo is the largest thing on screen and loads at once.
 */
export function Lookbook({ looks, name, heading, dress = TODAY, lead = false }: { looks: Look[]; name: string; heading?: string; dress?: LookbookDress; lead?: boolean }) {
  const [active, setActive] = useState(0);
  // The one pin card that is open, if any.
  const [pin, setPin] = useState<string | null>(null);
  const still = useReducedMotion() ?? false;
  const headingId = useId();
  // Where a press on a waiting model began, so a swipe that ends on one does not count as choosing it.
  const press = useRef<{ x: number; y: number } | null>(null);
  const count = looks.length;

  const go = useCallback(
    (to: number) => {
      const next = Math.min(Math.max(to, 0), count - 1);
      setPin(null);
      setActive(next);
      track("look_open", { look: looks[next]?.id ?? "", slug: productSlugHere() });
    },
    [count, looks],
  );

  // An open card closes on a tap anywhere outside the pins, or on Escape.
  useEffect(() => {
    if (pin === null) return;
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Element && e.target.closest("[data-look-pin]"))) setPin(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPin(null);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [pin]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: count - 1 };
    if (e.key in keys) {
      e.preventDefault();
      go(keys[e.key]);
    }
  };

  if (count === 0) return null;
  const current = looks[active];
  // Room kept for a title or a Shop the look line whenever any look has one, so no look is shorter than another.
  const titled = looks.some((l) => l.title);
  const shoppable = looks.some((l) => l.pieces.length > 0);
  const number = String(active + 1).padStart(2, "0");

  return (
    <LazyMotion features={domMax}>
      <section aria-labelledby={headingId} className={dress.frame}>
        <h2 id={headingId} className={cn("text-[0.7rem]", dress.label, "text-muted-foreground")}>
          {heading || "Lookbook"}
        </h2>
        <div className="mt-6 grid gap-8 lg:grid-cols-[2fr_1fr] lg:gap-16">
          <div role="group" aria-roledescription="carousel" aria-label={heading || `${name} lookbook`} tabIndex={0} onKeyDown={onKeyDown} className="relative outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            <m.div
              className={cn("relative aspect-[3/4] touch-pan-y overflow-hidden bg-surface sm:aspect-[4/3]", dress.stage)}
              drag={still ? false : "x"}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.12}
              onDragEnd={(_, info) => {
                if (info.offset.x < -SWIPE) go(active + 1);
                else if (info.offset.x > SWIPE) go(active - 1);
              }}
            >
              {looks.map((look, i) => {
                const offset = i - active;
                if (Math.abs(offset) > WINDOW) return null;
                return (
                  <m.div
                    key={look.id || i}
                    aria-hidden={offset !== 0}
                    initial={false}
                    animate={place(offset, still)}
                    transition={{ duration: duration.slow, ease }}
                    style={{ zIndex: WINDOW - Math.abs(offset) }}
                    className="pointer-events-none absolute inset-x-[12%] inset-y-[4%] flex items-end justify-center will-change-transform [container-type:size]"
                  >
                    {/* The photo's own shape, as large as fits the stage, so a pin at x and y lands on the piece. A model
                        waiting behind is a way to that look: clicking or tapping it brings it forward. The front look
                        only catches taps on the model in its middle, so its see-through sides never cover the models
                        waiting beside it (on a phone they sit inside its box). */}
                    <div
                      className={cn("relative", offset === -1 ? "pointer-events-auto cursor-pointer" : "pointer-events-none")}
                      style={{ aspectRatio: `${look.image.width} / ${look.image.height}`, width: `min(100cqw, calc(100cqh * ${look.image.width} / ${look.image.height}))` }}
                      onPointerDown={(e) => {
                        press.current = { x: e.clientX, y: e.clientY };
                      }}
                      onClick={(e) => {
                        const from = press.current;
                        if (offset !== -1 || (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8)) return;
                        go(i);
                      }}
                    >
                      <ProductImage image={{ ...look.image, alt: offset === 0 ? look.image.alt || `${name}, look ${i + 1}` : "" }} sizes={STAGE_SIZES} priority={lead && i === 0} className="size-full object-contain drop-shadow-[0_24px_32px_rgba(0,0,0,0.18)]" />
                      {offset === 0 ? <span aria-hidden className="pointer-events-auto absolute inset-y-0 right-[30%] left-[30%]" /> : null}
                      {offset === 0
                        ? look.pieces.map((p, n) => {
                            const key = `${p.slug}-${n}`;
                            return <LookPin key={key} piece={p} card={dress.pin} still={still} open={pin === key} onOpen={(on) => setPin((was) => (on ? key : was === key ? null : was))} />;
                          })
                        : null}
                    </div>
                  </m.div>
                );
              })}
            </m.div>
            {/* The arrows sit on the first line and the lines under the number keep their room on every look, so moving
                between looks never shifts the arrows or the pieces below (owner, 8 Dec 2026). */}
            <div className="mt-5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="flex items-baseline gap-3 font-luxe text-3xl leading-none text-ink sm:text-4xl" aria-live="polite">
                  <span className="sr-only">Look {active + 1} of {count}</span>
                  <span aria-hidden>Look</span>
                  <span aria-hidden className="relative inline-flex h-[1.1em] overflow-hidden tabular-nums">
                    <AnimatePresence initial={false} mode="popLayout">
                      <m.span key={number} initial={still ? { opacity: 0 } : { y: "100%" }} animate={still ? { opacity: 1 } : { y: "0%" }} exit={still ? { opacity: 0 } : { y: "-100%" }} transition={{ duration: still ? 0.15 : 0.55, ease }}>
                        {number}
                      </m.span>
                    </AnimatePresence>
                  </span>
                </p>
                {titled ? <p className="mt-2 min-h-5 truncate text-sm text-muted-foreground">{current.title}</p> : null}
                {shoppable ? (
                  <div className="mt-2 min-h-11">
                    {current.pieces.length > 0 ? (
                      <Link href={`/products/${current.pieces[0].slug}`} className={cn("text-[0.65rem]", dress.label, "inline-flex min-h-11 items-center gap-1.5 text-foreground underline underline-offset-8 transition-colors hover:text-muted-foreground")}>
                        Shop the look
                        <ArrowRight aria-hidden strokeWidth={1.5} className="size-3.5" />
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" aria-label="Previous look" disabled={active === 0} onClick={() => go(active - 1)} className={dress.arrow}>
                  <ArrowLeft aria-hidden strokeWidth={1.5} className="size-4" />
                </button>
                <button type="button" aria-label="Next look" disabled={active === count - 1} onClick={() => go(active + 1)} className={dress.arrow}>
                  <ArrowRight aria-hidden strokeWidth={1.5} className="size-4" />
                </button>
              </div>
            </div>
          </div>
          {current.pieces.length > 0 ? (
            <div>
              <h3 className={cn("text-[0.65rem]", dress.label, "text-muted-foreground")}>In this look</h3>
              <ul aria-label={`Pieces in look ${active + 1}`} className="-mx-(--gutter) mt-4 flex snap-x list-none gap-4 overflow-x-auto px-(--gutter) lg:mx-0 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0">
                {current.pieces.map((p, n) => {
                  const key = `${p.slug}-${n}`;
                  return <Piece key={key} piece={p} corners={dress.piece} label={dress.label} marked={pin === key} onMark={(on) => setPin((was) => (on ? key : was === key ? null : was))} />;
                })}
              </ul>
            </div>
          ) : null}
        </div>
      </section>
    </LazyMotion>
  );
}
