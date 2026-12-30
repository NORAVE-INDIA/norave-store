"use client";

import Link from "next/link";
import { type MouseEvent, type ReactNode, useState } from "react";

import { ChangingPhoto } from "@/components/shared/changing-photo";
import { HeadingRise } from "@/components/shared/heading-rise";
import type { ProductCard } from "@/lib/api/products";
import { keyboardFocus } from "@/lib/focus";
import { piecePrice } from "@/lib/format/price";
import { FULL_WIDTH } from "@/lib/photo-sizes";
import { cn } from "@/lib/utils";

import { PieceNote } from "./piece-note";
import { stockToShow } from "./stock-label";

const SIZES = `(min-width: 768px) 45vw, ${FULL_WIDTH}`;

/** Two digit number of a row: 01, 02, ... */
export function rowNumber(i: number): string {
  return String(i + 1).padStart(2, "0");
}

/** True on a device whose main pointer is a finger, where the first tap only shows the piece. */
function touchFirst(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: none)").matches;
}

/**
 * The products as a quiet numbered list (01, 02, ...). Pointing at or focusing a name brings its photo up beside the
 * list, burning through the one before; on a phone the photo stays in view above the list, the first tap shows a piece and the second opens it.
 */
export function LuminaList({ products, heading, headingId, more }: { products: ProductCard[]; heading: string; headingId: string; more?: ReactNode }) {
  const [active, setActive] = useState(0);
  if (products.length === 0) return null;
  const shown = products[Math.min(active, products.length - 1)];

  const onTap = (e: MouseEvent<HTMLAnchorElement>, i: number) => {
    if (i !== active && touchFirst()) {
      e.preventDefault();
      setActive(i);
    }
  };

  return (
    <section aria-labelledby={headingId} className="container-page py-16 md:py-24">
      {heading ? (
        <HeadingRise as="h2" id={headingId} text={heading} className="mb-10 font-luxe text-[clamp(1.75rem,3.6vw,3rem)] leading-tight font-light text-balance text-ink md:mb-14" />
      ) : null}
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] md:gap-14">
        <div className="sticky under-header z-10 aspect-[3/2] overflow-hidden bg-surface max-md:top-(--header-shown) md:order-2 md:aspect-[4/5] md:self-start">
          {shown.image ? <ChangingPhoto image={{ ...shown.image, alt: shown.image.alt || shown.name }} sizes={SIZES} className="size-full object-cover" /> : null}
        </div>
        <ol className="md:order-1">
          {products.map((p, i) => {
            const on = i === active;
            return (
              <li key={p.slug} className="border-t border-border last:border-b">
                <Link
                  href={`/products/${p.slug}`}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setActive(i)}
                  onFocus={(e) => keyboardFocus(e.currentTarget) && setActive(i)}
                  onClick={(e) => onTap(e, i)}
                  className="group grid min-h-16 grid-cols-[3rem_minmax(0,1fr)_auto] items-baseline gap-4 py-5 outline-offset-4 md:py-6"
                >
                  <span className={cn("text-xs tabular-nums transition-colors duration-(--duration-base)", on ? "text-foreground" : "text-muted-foreground")}>{rowNumber(i)}</span>
                  <span
                    className={cn(
                      "font-luxe text-[clamp(1.35rem,2.6vw,2.25rem)] leading-tight font-light transition-[color,transform] duration-(--duration-base) ease-(--ease-soft) motion-reduce:transition-none",
                      on ? "translate-x-2 text-ink" : "text-muted-foreground",
                    )}
                  >
                    {p.name}
                  </span>
                  <span className="flex flex-col items-end gap-0.5 text-sm tabular-nums">
                    <span className={on ? "text-foreground" : "text-muted-foreground"}>{piecePrice(p.price_paise)}</span>
                    <PieceNote stock={stockToShow(p.sell_state, p.stock)} offerEndsAt={p.offer_ends_at} sellState={p.sell_state} className="text-xs text-muted-foreground" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
      {more}
    </section>
  );
}
