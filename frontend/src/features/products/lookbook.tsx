"use client";

import Link from "next/link";
import { AnimatePresence, domMax, LazyMotion, m, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { productSlugHere, track } from "@/lib/analytics/track";
import type { Look, LookPiece } from "@/lib/api/products";
import { formatPrice } from "@/lib/format/price";
import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { LookPin } from "./look-pin";

/** How many looks stand on the catwalk at once: the active one and this many on each side. */
const WINDOW = 2;
const STAGE_SIZES = "(min-width: 1024px) 50vw, 100vw";
const PIECE_SIZES = "(min-width: 1024px) 12vw, 40vw";
const SWIPE = 48;
const ARROW = "flex size-11 items-center justify-center border border-border text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-30";

/** Where a look stands by its distance from the active one: upcoming looks wait to the right, passed ones left. */
function place(offset: number, still: boolean) {
  if (still) return { x: "0%", y: "0%", scale: 1, opacity: offset === 0 ? 1 : 0, filter: "blur(0px)" };
  const away = Math.abs(offset);
  return {
    x: `${offset * 34}%`,
    y: `${-away * 6}%`,
    scale: 1 - away * 0.18,
    opacity: away === 0 ? 1 : away === 1 ? 0.55 : 0.3,
    filter: `blur(${away * 3}px)`,
  };
}

function Piece({ piece }: { piece: LookPiece }) {
  return (
    <li className="w-36 shrink-0 snap-start lg:w-full">
      <Link href={`/products/${piece.slug}`} className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
        <div className="aspect-[4/5] overflow-hidden bg-surface">
          {piece.image ? <ProductImage image={{ ...piece.image, alt: "" }} sizes={PIECE_SIZES} className="size-full object-cover transition-transform duration-(--duration-slow) ease-(--ease-soft) group-hover:scale-[1.03] motion-reduce:transition-none" /> : null}
        </div>
        <p className="tracking-label mt-2 text-[0.65rem] uppercase text-foreground">{piece.name}</p>
        <p className="text-sm text-muted-foreground">
          {formatPrice(piece.price_paise)}
          {piece.mrp_paise !== null && piece.mrp_paise > piece.price_paise ? <s className="ml-2 text-xs">{formatPrice(piece.mrp_paise)}</s> : null}
        </p>
      </Link>
    </li>
  );
}

/**
 * The runway lookbook: the looks queue up in depth along a catwalk and the next model walks forward into
 * focus on a swipe, the arrows or the arrow keys, while the rest wait blurred behind. The pieces worn in the
 * active look sit beside it with their prices. Nothing shows when the product has no looks.
 */
export function Lookbook({ looks, name, heading }: { looks: Look[]; name: string; heading?: string }) {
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
  const number = String(active + 1).padStart(2, "0");

  return (
    <LazyMotion features={domMax}>
      <section aria-labelledby={headingId} className="container-page border-t border-border py-12 lg:py-20">
        <h2 id={headingId} className="tracking-label text-[0.7rem] font-normal uppercase text-muted-foreground">
          {heading || "Lookbook"}
        </h2>
        <div className="mt-6 grid gap-8 lg:grid-cols-[2fr_1fr] lg:gap-16">
          <div role="group" aria-roledescription="carousel" aria-label={`${name} lookbook`} tabIndex={0} onKeyDown={onKeyDown} className="relative outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            <m.div
              className="relative aspect-[3/4] touch-pan-y overflow-hidden bg-surface sm:aspect-[4/3]"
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
                      className={cn("relative", offset === 0 ? "pointer-events-none" : "pointer-events-auto cursor-pointer")}
                      style={{ aspectRatio: `${look.image.width} / ${look.image.height}`, width: `min(100cqw, calc(100cqh * ${look.image.width} / ${look.image.height}))` }}
                      onPointerDown={(e) => {
                        press.current = { x: e.clientX, y: e.clientY };
                      }}
                      onClick={(e) => {
                        const from = press.current;
                        if (offset === 0 || (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8)) return;
                        go(i);
                      }}
                    >
                      <ProductImage image={{ ...look.image, alt: offset === 0 ? look.image.alt || `${name}, look ${i + 1}` : "" }} sizes={STAGE_SIZES} className="size-full object-contain drop-shadow-[0_24px_32px_rgba(0,0,0,0.18)]" />
                      {offset === 0 ? <span aria-hidden className="pointer-events-auto absolute inset-y-0 right-[30%] left-[30%]" /> : null}
                      {offset === 0
                        ? look.pieces.map((p, n) => {
                            const key = `${p.slug}-${n}`;
                            return <LookPin key={key} piece={p} still={still} open={pin === key} onOpen={(on) => setPin((was) => (on ? key : was === key ? null : was))} />;
                          })
                        : null}
                    </div>
                  </m.div>
                );
              })}
            </m.div>
            <div className="mt-5 flex items-end justify-between gap-4">
              <div>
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
                {current.title ? <p className="mt-2 text-sm text-muted-foreground">{current.title}</p> : null}
                {current.pieces.length > 0 ? (
                  <Link href={`/products/${current.pieces[0].slug}`} className="tracking-label mt-2 inline-flex min-h-11 items-center text-[0.65rem] uppercase text-foreground underline underline-offset-8 transition-colors hover:text-muted-foreground">
                    Shop the look
                  </Link>
                ) : null}
              </div>
              <div className="flex gap-2">
                <button type="button" aria-label="Previous look" disabled={active === 0} onClick={() => go(active - 1)} className={cn(ARROW)}>
                  <span aria-hidden>&larr;</span>
                </button>
                <button type="button" aria-label="Next look" disabled={active === count - 1} onClick={() => go(active + 1)} className={cn(ARROW)}>
                  <span aria-hidden>&rarr;</span>
                </button>
              </div>
            </div>
          </div>
          {current.pieces.length > 0 ? (
            <div>
              <h3 className="tracking-label text-[0.65rem] font-normal uppercase text-muted-foreground">In this look</h3>
              <ul aria-label={`Pieces in look ${active + 1}`} className="-mx-(--gutter) mt-4 flex snap-x list-none gap-4 overflow-x-auto px-(--gutter) lg:mx-0 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0">
                {current.pieces.map((p) => (
                  <Piece key={p.slug} piece={p} />
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>
    </LazyMotion>
  );
}
