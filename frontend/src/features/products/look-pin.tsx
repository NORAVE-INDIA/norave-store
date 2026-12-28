"use client";

import { AnimatePresence, m } from "motion/react";
import Link from "next/link";
import type { MouseEvent } from "react";

import type { LookPiece } from "@/lib/api/products";
import { keyboardFocus } from "@/lib/focus";
import { formatPrice, piecePrice } from "@/lib/format/price";
import { ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Keeps a pin place inside the photo, whatever arrives. */
export function pinPlace(v: number | undefined): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return 0.5;
  return Math.min(1, Math.max(0, v));
}

/** True on a device whose main pointer is a finger: the first tap opens the card, the second follows the link. */
function touchFirst(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: none)").matches;
}

type Props = {
  piece: LookPiece;
  still: boolean;
  /** Only one card is open at a time; the lookbook holds which one and closes it on a tap outside or Escape. */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Added to the small card (its corners), when the page dresses the pin its own way. */
  card?: string;
};

/**
 * A pin on a look photo for one piece worn in it. Pointing at it or focusing it with the keyboard shows a small card
 * with the piece's name and price; it is a real link to the piece. On a phone the first tap shows the card.
 */
export function LookPin({ piece, still, open, onOpen, card }: Props) {
  const x = pinPlace(piece.x);
  const y = pinPlace(piece.y);
  const right = x > 0.5;
  const below = y < 0.18;

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!open && touchFirst()) {
      e.preventDefault();
      onOpen(true);
    }
  };

  return (
    <div data-look-pin className="pointer-events-auto absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>
      <Link
        href={`/products/${piece.slug}`}
        onPointerEnter={(e) => e.pointerType === "mouse" && onOpen(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && onOpen(false)}
        onFocus={(e) => keyboardFocus(e.currentTarget) && onOpen(true)}
        onBlur={() => onOpen(false)}
        onClick={onClick}
        aria-label={`${piece.name}, ${piecePrice(piece.price_paise)}`}
        className="group relative flex size-11 items-center justify-center rounded-full outline-offset-2"
      >
        {!still ? <span aria-hidden className="absolute size-7 rounded-full border border-background/70 opacity-60" /> : null}
        <span
          aria-hidden
          className={cn(
            "relative size-3.5 rounded-full border-2 border-background bg-ink shadow-[0_1px_6px_rgba(0,0,0,0.35)] transition-transform duration-(--duration-base) ease-(--ease-soft) motion-reduce:transition-none",
            open && "scale-125",
          )}
        />
        <AnimatePresence>
          {open ? (
            <m.span
              aria-hidden
              initial={still ? { opacity: 0 } : { opacity: 0, clipPath: "inset(0% 0% 100% 0%)" }}
              animate={still ? { opacity: 1 } : { opacity: 1, clipPath: "inset(0% 0% 0% 0%)" }}
              exit={{ opacity: 0 }}
              transition={{ duration: still ? 0.15 : 0.35, ease }}
              className={cn(
                "pointer-events-none absolute flex w-max max-w-[min(14rem,34vw)] min-w-28 flex-col gap-0.5 bg-background px-3 py-2 text-left shadow-[0_8px_24px_rgba(0,0,0,0.16)]",
                right ? "right-full mr-2" : "left-full ml-2",
                below ? "top-0" : "bottom-0",
                card,
              )}
            >
              <span className="text-sm leading-snug text-balance text-foreground">{piece.name}</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {piecePrice(piece.price_paise)}
                {piece.mrp_paise !== null && piece.mrp_paise > piece.price_paise ? <s className="ml-2">{formatPrice(piece.mrp_paise)}</s> : null}
              </span>
            </m.span>
          ) : null}
        </AnimatePresence>
      </Link>
    </div>
  );
}
