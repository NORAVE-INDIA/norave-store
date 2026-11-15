"use client";

import { ArrowUpRight, X } from "lucide-react";
import Link from "next/link";

import { ProductImage } from "@/components/shared/product-image";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { TrendingItem } from "@/lib/api/trending";
import { stockLabel, stockToShow } from "@/features/products/stock-label";
import { formatPrice, formatSaving } from "@/lib/format/price";

type Props = { item: TrendingItem | null; index: number; total: number; side: "right" | "bottom"; onClose: () => void;
  /** Where focus goes back to when the piece is put back: the rail. */
  returnFocus: React.RefObject<HTMLElement | null> };

/**
 * A piece lifted off the rail: the photo large, the name, price, sizes on sale
 * and the way to its page. A sheet from the bottom on phones and from the side
 * on wider screens; Escape or the backdrop puts it back.
 */
export function RailDetail({ item, index, total, side, onClose, returnFocus }: Props) {
  const saving = item ? formatSaving(item.price_paise, item.mrp_paise) : null;
  const label = item ? stockLabel(stockToShow(item.sell_state, item.stock)) : null;
  return (
    <Sheet open={item !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <SheetContent side={side} finalFocus={returnFocus} showCloseButton={false} className="gap-0 overflow-y-auto p-0 data-[side=bottom]:max-h-[92svh] data-[side=right]:w-[min(30rem,92vw)] data-[side=right]:max-w-none">
        {/* Its own close button with a solid ground, so it reads over any photo. */}
        <SheetClose render={<button type="button" />} className="absolute top-3 right-3 z-10 flex size-11 items-center justify-center border border-border bg-background/90 text-foreground backdrop-blur-sm">
          <X aria-hidden className="size-4" />
          <span className="sr-only">Close</span>
        </SheetClose>
        {item ? (
          <div className="flex flex-col">
            <div className="relative aspect-[4/5] max-h-[52svh] w-full overflow-hidden bg-surface md:max-h-none">
              {item.image ? <ProductImage image={{ ...item.image, alt: item.image.alt || item.name }} sizes="(min-width: 768px) 30rem, 100vw" className="object-cover" /> : null}
            </div>
            <div className="flex flex-col gap-4 px-6 pt-6 pb-8">
              <p className="tracking-label text-[0.65rem] tabular-nums uppercase text-muted-foreground">
                {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
              </p>
              <SheetTitle className="font-display text-3xl leading-tight text-balance text-ink">{item.name}</SheetTitle>
              <SheetDescription render={<div />} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-base text-foreground">
                <span>{formatPrice(item.price_paise)}</span>
                {item.mrp_paise !== null && saving ? (
                  <>
                    <s className="text-muted-foreground">{formatPrice(item.mrp_paise)}</s>
                    <span className="text-sm text-muted-foreground">{saving}</span>
                  </>
                ) : null}
              </SheetDescription>
              {label ? <p className="tracking-label text-[0.65rem] uppercase text-muted-foreground">{label}</p> : null}
              {item.sizes.length > 0 ? (
                <ul aria-label="Sizes" className="flex list-none flex-wrap gap-2">
                  {item.sizes.map((s) => (
                    <li key={s} className="border border-border px-3 py-1.5 text-sm text-foreground">
                      {s}
                    </li>
                  ))}
                </ul>
              ) : null}
              <Link
                href={`/products/${item.slug}`}
                className="group mt-2 inline-flex h-12 items-center justify-center gap-2 bg-foreground px-6 text-sm tracking-wide text-background transition-opacity duration-(--duration-base) hover:opacity-90"
              >
                View product
                <ArrowUpRight aria-hidden className="size-4 transition-transform duration-(--duration-base) ease-(--ease-soft) group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
              {item.rail?.model?.credit ? <p className="text-xs text-muted-foreground">{item.rail.model.credit}</p> : null}
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
