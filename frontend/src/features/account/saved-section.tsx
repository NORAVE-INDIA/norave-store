"use client";

import Link from "next/link";
import { memo } from "react";

import { Ornament } from "@/components/shared/ornament";
import { ProductImage } from "@/components/shared/product-image";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { SavedPiece } from "@/lib/api/account";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";
import { QuickAdd } from "@/v2/kit/quick-add";

import { FRAME_WORDS } from "@/lib/frame-words";

import { useNoteWords } from "../products/piece-note";
import { type NoteWords, stockLabel, stockToShow } from "../products/stock-label";
import { SaveHeart } from "./save-heart";
import { useSaved } from "./use-saved";

/** One line on where a saved piece stands today, or nothing when it can be bought now. */
export function savedLine(p: Pick<SavedPiece, "sell_state" | "stock">, words: NoteWords = FRAME_WORDS): string {
  if (p.sell_state === "notify") return "Next batch opens soon";
  if (p.sell_state === "preorder") return "Pre-order";
  return stockLabel(stockToShow(p.sell_state, p.stock), null, words) ?? "";
}

/**
 * Saved pieces (Phase 4, step 4c): the pieces the shopper saved with the heart, newest first, with where each stands
 * today and the card's own button to buy it, reserve it or hear when it is back (G3). The heart lets one go. Pieces no
 * longer on the store are kept but not shown.
 */
export function SavedSection() {
  const saved = useSaved();
  if (saved.loading) return <SavedSkeleton />;
  if (saved.failed) return <p className="text-sm text-muted-foreground">Your saved pieces could not be read just now. Please try again in a moment.</p>;
  const pieces = saved.pieces.filter((p) => p.name); // a heart tapped a moment ago waits for its card
  if (pieces.length === 0) return <p className="text-sm text-pretty text-muted-foreground">Nothing saved yet. Tap the heart on a piece to keep it here.</p>;
  return (
    <>
      {saved.error ? (
        <p role="alert" className="mb-3 text-sm text-foreground">
          {saved.error}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {pieces.map((p) => (
          <SavedRow key={p.slug} piece={p} />
        ))}
      </ul>
      <p className="mt-3 text-sm text-pretty text-muted-foreground">
        With offers on in your{" "}
        <a href="#messages" className="text-foreground underline decoration-current/40 underline-offset-4 hover:decoration-current">
          message choices
        </a>
        , we also write when a piece you saved costs less.
      </p>
    </>
  );
}

const SavedRow = memo(function SavedRow({ piece }: { piece: SavedPiece }) {
  const line = savedLine(piece, useNoteWords());
  return (
    <li className="flex items-center gap-4 py-4">
      <Link href={`/products/${piece.slug}`} className="flex min-w-0 flex-1 items-center gap-4 underline-offset-4 hover:[&_.name]:underline">
        <span className="relative block aspect-[4/5] w-16 shrink-0 overflow-hidden bg-surface">
          {piece.image ? (
            <ProductImage image={{ ...piece.image, alt: piece.image.alt || piece.name }} sizes="64px" className="size-full object-cover" />
          ) : (
            <span aria-hidden className="flex size-full items-center justify-center">
              <Ornament className="scale-50" />
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="name font-luxe text-lg leading-snug break-words text-ink">{piece.name}</span>
          <span className="text-sm text-foreground">{formatPrice(piece.price_paise)}</span>
          {line ? <span className="tracking-label text-[0.7rem] uppercase text-muted-foreground">{line}</span> : null}
        </span>
      </Link>
      <QuickAdd card={piece} />
      <SaveHeart slug={piece.slug} name={piece.name} variant="card" className="rounded-full" />
    </li>
  );
});

export function SavedSkeleton() {
  return (
    <ul aria-busy aria-label="Loading" className="flex flex-col divide-y divide-border border-y border-border">
      {[0, 1].map((i) => (
        <li key={i} className="flex items-center gap-4 py-4">
          <Skeleton className="aspect-[4/5] w-16" />
          <span className="flex flex-1 flex-col gap-2">
            <Skeleton className={cn("h-5", skeletonWidth(i))} />
            <Skeleton className={cn("h-4", skeletonWidth(i + 3))} />
          </span>
        </li>
      ))}
    </ul>
  );
}
