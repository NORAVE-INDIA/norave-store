"use client";

import { ArrowUpRight, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { V2_LABEL, V2_PILL } from "@/components/shared/solid-button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { TrendingItem } from "@/lib/api/trending";
import { stockLabel, stockToShow } from "@/features/products/stock-label";
import { formatPrice, formatSaving } from "@/lib/format/price";
import { QuickPieceSkeleton } from "@/v2/kit/quick-piece-skeleton";
import { duration, ease } from "@/v2/motion";

// The piece's story and purchase block (with the Markdown they need) load when a piece is opened, never with the page.
const QuickPiece = dynamic(() => import("@/v2/kit/quick-piece").then((m) => m.QuickPiece), { loading: () => <QuickPieceSkeleton /> });

type Props = { item: TrendingItem | null; index: number; total: number; side: "right" | "bottom"; onClose: () => void;
  /** Where focus goes back to when the piece is put back: the rail. */
  returnFocus: React.RefObject<HTMLElement | null> };

/** Is this the new store's page? The rail is drawn by the same section in both stores, so the frame's mark says. */
function inV2Store(): boolean {
  return typeof document !== "undefined" && document.querySelector('[data-store="v2"]') !== null;
}

/** The new store's opening (19d): the photo settles from a slight zoom while the words rise in one after another. */
const PHOTO = { hidden: { opacity: 0, scale: 1.04 }, shown: { opacity: 1, scale: 1, transition: { duration: 0.45, ease: ease.out } } };
const WORDS = { hidden: {}, shown: { transition: { delayChildren: 0.08, staggerChildren: 0.045 } } };
const LINE = { hidden: { opacity: 0, y: 12 }, shown: { opacity: 1, y: 0, transition: { duration: duration.sheetIn, ease: ease.out } } };
const STILL = { hidden: { opacity: 0 }, shown: { opacity: 1, transition: { duration: duration.popover } } };

/**
 * A piece lifted off the rail: the photo large, the name, price, sizes on sale
 * and the way to its page. A sheet from the bottom on phones and from the side
 * on wider screens; Escape or the backdrop puts it back. In the new store the
 * sheet is a rounded card with round controls, and it opens with motion (a plain
 * fade for a shopper who asks for less motion); today's store keeps it still.
 */
export function RailDetail({ item, index, total, side, onClose, returnFocus }: Props) {
  const saving = item ? formatSaving(item.price_paise, item.mrp_paise) : null;
  const label = item ? stockLabel(stockToShow(item.sell_state, item.stock)) : null;
  const reduce = useReducedMotion();
  // Read only once a piece is open (after a tap), so the server never draws it.
  const moving = item !== null && inV2Store();
  const photo = moving ? (reduce ? STILL : PHOTO) : undefined;
  const line = moving ? (reduce ? STILL : LINE) : undefined;
  // Set when the bag opening closes the sheet: the bag holds the focus then, so it is not handed back to the rail.
  const toBag = useRef(false);
  const afterClose = () => {
    if (!toBag.current) return returnFocus.current ?? true;
    toBag.current = false;
    return false;
  };
  const priceLine = item ? (
    <>
      <span>{formatPrice(item.price_paise)}</span>
      {item.mrp_paise !== null && saving ? (
        <>
          <s className="text-muted-foreground">{formatPrice(item.mrp_paise)}</s>
          <span className="text-sm text-muted-foreground">{saving}</span>
        </>
      ) : null}
    </>
  ) : null;
  // The rail's own price, sizes and link: today's whole sheet, and the new store's stand in when the piece cannot load.
  // Plain blocks: the new store already moves them in as one line.
  const basic = item ? (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-base text-foreground">{priceLine}</div>
      {label ? <p className={`tracking-label text-[0.65rem] uppercase text-muted-foreground ${V2_LABEL}`}>{label}</p> : null}
      {item.sizes.length > 0 ? (
        <ul aria-label="Sizes" className="flex list-none flex-wrap gap-2">
          {item.sizes.map((s) => (
            <li key={s} className="border border-border px-3 py-1.5 text-sm text-foreground v2:rounded-full v2:px-4">
              {s}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2 flex">
        <Link
          href={`/products/${item.slug}`}
          className={`group inline-flex h-12 flex-1 items-center justify-center gap-2 bg-foreground px-6 text-sm tracking-wide text-background transition-opacity duration-(--duration-base) hover:opacity-90 v2:transition-transform v2:duration-120 v2:ease-snap ${V2_PILL}`}
        >
          View product
          <ArrowUpRight aria-hidden className="size-4 transition-transform duration-(--duration-base) ease-(--ease-soft) group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </Link>
      </div>
    </>
  ) : null;
  return (
    <Sheet open={item !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <SheetContent
        side={side}
        finalFocus={afterClose}
        showCloseButton={false}
        className="gap-0 overflow-y-auto p-0 data-[side=bottom]:max-h-[92svh] data-[side=right]:w-[min(30rem,92vw)] data-[side=right]:max-w-none v2:border-0 v2:bg-card v2:data-[side=bottom]:rounded-t-card v2:data-[side=right]:rounded-l-card"
      >
        {/* Its own close button with a solid ground, so it reads over any photo. The new store's longer sheet keeps it in
            the top corner while it scrolls, so the way out is always in sight; the negative margin lays the photo under it. */}
        <SheetClose
          render={<button type="button" />}
          className="absolute top-3 right-3 z-10 flex size-11 items-center justify-center border border-border bg-background/90 text-foreground backdrop-blur-sm v2:sticky v2:mt-3 v2:mr-3 v2:-mb-14 v2:shrink-0 v2:self-end v2:rounded-full v2:bg-card/80 v2:backdrop-blur-md v2:transition-transform v2:duration-120 v2:ease-snap v2:active:scale-[0.97]"
        >
          <X aria-hidden className="size-4" />
          <span className="sr-only">Close</span>
        </SheetClose>
        {item ? (
          <motion.div key={item.slug} className="flex flex-col" initial={moving ? "hidden" : false} animate="shown">
            <div className="relative aspect-[4/5] max-h-[52svh] w-full overflow-hidden bg-surface md:max-h-none">
              {item.image ? (
                <motion.div variants={photo} className="absolute inset-0">
                  <ProductImage image={{ ...item.image, alt: item.image.alt || item.name }} sizes="(min-width: 768px) 30rem, 100vw" className="object-cover" />
                </motion.div>
              ) : null}
            </div>
            <motion.div variants={moving ? WORDS : undefined} className="flex flex-col gap-4 px-6 pt-6 pb-8 v2:md:px-8">
              <motion.p variants={line} className={`tracking-label text-[0.65rem] tabular-nums uppercase text-muted-foreground ${V2_LABEL}`}>
                {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
              </motion.p>
              <motion.div variants={line}>
                <SheetTitle className="font-display text-3xl leading-tight text-balance text-ink">{item.name}</SheetTitle>
              </motion.div>
              {/* The sheet's spoken description is its price line, shown in the purchase block (new store) or the line below. */}
              <SheetDescription className="sr-only">{priceLine}</SheetDescription>
              {moving ? (
                <motion.div variants={line}>
                  <QuickPiece
                    slug={item.slug}
                    onClose={() => {
                      toBag.current = true;
                      onClose();
                    }}
                    fallback={<div className="flex flex-col gap-4">{basic}</div>}
                  />
                </motion.div>
              ) : (
                basic
              )}
              {item.rail?.model?.credit ? (
                <motion.p variants={line} className="text-xs text-muted-foreground">
                  {item.rail.model.credit}
                </motion.p>
              ) : null}
            </motion.div>
          </motion.div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
