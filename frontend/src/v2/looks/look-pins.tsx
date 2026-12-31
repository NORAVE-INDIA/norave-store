"use client";

import { ArrowRight } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import Link from "next/link";
import { type CSSProperties, type MouseEvent, useEffect, useRef, useState } from "react";

import { Ornament } from "@/components/shared/ornament";
import { ProductImage } from "@/components/shared/product-image";
import type { LookPiece } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { CardLink } from "../kit/card-link";
import { Price } from "../kit/price";
import { duration, ease } from "../motion";
import { HER_ARROW } from "../women/kit";

/** How a side dresses its looks: the cut of each photo, its mark on a piece (`spot` colours the mark's light) and its headings. */
export type LookDress = { tall: string; wide: string; close: string; /** a photo inside a close one's frame */ inner: string; mark: string; spot: string; title: string };

/** One pin: its piece and where it stands on the whole photo and on the slice a phone shows, null where that leaves it out. */
export type Pin = { piece: LookPiece; x: number; y: number; phone: number | null };

const percent = (n: number) => `${(n * 100).toFixed(2)}%`;
const hrefOf = (p: LookPiece) => `/products/${p.slug}`;

/**
 * The marks on a look's photo, one on each piece worn (owner, 28 Dec 2026): pearls on her side, silver on his. A first press opens the piece's card beside
 * its mark; pressing the same mark again, or the card, goes to the piece's page, the photo in the card growing into
 * the page's own. A press anywhere else, or Escape, puts the card away. The rows beside the photo name the same pieces
 * with their prices, so all of it is left out of the reading and Tab order. A mark and its row light up together
 * (`data-look` in women.css).
 */
export function LookPins({ pins, dress }: { pins: Pin[]; dress: LookDress }) {
  const [open, setOpen] = useState<number | null>(null);
  const still = useReducedMotion() ?? false;
  const all = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open === null) return;
    const away = (e: PointerEvent) => {
      if (!all.current?.contains(e.target as Node)) setOpen(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const press = (e: MouseEvent, i: number) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window, as any link
    e.preventDefault();
    // Found by its mark: the card before it may still be on its way out.
    if (open === i) all.current?.querySelector<HTMLElement>(`[data-card="${i}"] a`)?.click();
    else setOpen(i);
  };

  const shown = open === null ? null : pins[open];
  return (
    <div ref={all} aria-hidden className="contents">
      {pins.map(({ piece, x, y, phone }, i) => (
        <Link
          key={piece.slug}
          href={hrefOf(piece)}
          tabIndex={-1}
          data-piece={i}
          data-open={open === i || undefined}
          onClick={(e) => press(e, i)}
          // Where Mission Control put the pin, on the whole photo and on the slice a phone shows.
          style={{ "--x": percent(x), "--y": percent(y), "--phone": percent(phone ?? 0) } as CSSProperties}
          className={cn("pin-spot absolute top-(--y) left-(--phone) z-10 grid size-11 -translate-1/2 place-items-center rounded-full outline-none md:left-(--x)", dress.spot, phone === null && "max-md:hidden")}
        >
          <span className={cn(dress.mark, "size-3 rounded-full md:size-4.5")} />
        </Link>
      ))}
      <LazyMotion features={domAnimation}>
        <AnimatePresence>
          {shown ? <PieceCard key={shown.piece.slug} pin={shown} at={open} still={still} dress={dress} /> : null}
        </AnimatePresence>
      </LazyMotion>
    </div>
  );
}

/**
 * Where the card stands: beside its mark, on the side with more room, so the person and the other marks stay in sight. Up and
 * down it slides by as much of itself as the mark has come down the photo, so it never leaves it.
 */
const PLACE = "absolute z-30 top-(--y) -translate-y-(--y)";

function PieceCard({ pin, at, still, dress }: { pin: Pin; /** which one it is, among the look's */ at: number | null; still: boolean; dress: LookDress }) {
  const { piece, x, y, phone } = pin;
  const [left, phoneLeft] = [x > 0.5, (phone ?? 0) > 0.5];
  const small = still ? 1 : 0.92;
  return (
    <div
      data-card={at}
      style={{ "--x": percent(x), "--y": percent(y), "--phone": percent(phone ?? 0) } as CSSProperties}
      className={cn(
        PLACE,
        phone === null && "max-md:hidden",
        phoneLeft ? "max-md:right-[calc(100%-var(--phone)+1.25rem)]" : "max-md:left-[calc(var(--phone)+1.25rem)]",
        left ? "md:right-[calc(100%-var(--x)+1.5rem)]" : "md:left-[calc(var(--x)+1.5rem)]",
      )}
    >
      <m.div
        initial={{ opacity: 0, scale: small }}
        animate={{ opacity: 1, scale: 1, transition: { duration: duration.sheetIn, ease: ease.out } }}
        exit={{ opacity: 0, scale: small, transition: { duration: duration.popover, ease: ease.inOut } }}
        // It opens out of its mark.
        className={cn("drop-shadow-(--her-shadow)", phoneLeft ? "max-md:origin-right" : "max-md:origin-left", left ? "md:origin-right" : "md:origin-left")}
      >
        <CardLink
          slug={piece.slug}
          tabIndex={-1}
          className={cn("group flex w-36 flex-col items-center bg-(--plate-solid) p-2 pb-4 text-center text-foreground md:w-52 md:p-2.5 md:pb-5", dress.close)}
          photo={
            <div className={cn("grid aspect-square w-full flex-none place-items-center overflow-hidden bg-surface md:aspect-[3/4]", dress.inner)}>
              {piece.image ? <ProductImage image={{ ...piece.image, alt: "" }} sizes="(min-width: 768px) 12rem, 11rem" className="size-full object-cover" /> : <Ornament />}
            </div>
          }
        >
          <span className="mt-2.5 flex w-full min-w-0 flex-col items-center gap-1 md:mt-3.5">
            <span className="font-luxe text-[1.15rem] leading-[1.05] font-medium text-balance md:text-[1.3rem]">{piece.name}</span>
            <Price paise={piece.price_paise} mrp={piece.mrp_paise} className="justify-center text-sm" />
            <span className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium">
              See the piece
              <ArrowRight aria-hidden strokeWidth={1.75} className={HER_ARROW} />
            </span>
          </span>
        </CardLink>
      </m.div>
    </div>
  );
}
