"use client";

import Link from "next/link";
import { useState } from "react";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { Product } from "@/lib/api/products";
import { track } from "@/lib/analytics/track";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

const QUIET_LINK =
  "tracking-label inline-flex min-h-11 items-center self-start text-[0.7rem] uppercase text-muted-foreground underline underline-offset-4 transition-colors duration-(--duration-base) hover:text-foreground";

type Props = {
  product: Pick<Product, "slug" | "name" | "fit_note" | "size_chart">;
  /** A page called size-guide is published: the sheet ends with a link to it. */
  guidePage: boolean;
};

/**
 * Size guide (Phase 4, step 4a): the product's size chart in a sheet, from the right on a computer and up from the
 * bottom on a phone, with its fit note and how to measure. It closes with Esc, the close button or a tap outside.
 */
export function SizeGuideSheet({ product, guidePage }: Props) {
  const [open, setOpen] = useState(false);
  const wide = useWide();
  const chart = product.size_chart;
  if (!chart) return null;
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) track("size_guide_open", { slug: product.slug });
      }}
    >
      <button type="button" onClick={() => setOpen(true)} className={QUIET_LINK}>
        Size guide
      </button>
      <SheetContent side={wide ? "right" : "bottom"} className={cn("gap-0 p-0", wide ? "w-full sm:max-w-lg" : "max-h-[85dvh]")}>
        <div className="border-b border-border px-6 pt-6 pb-5 pr-14">
          <SheetTitle className="font-luxe text-3xl font-light text-ink">Size guide</SheetTitle>
          <SheetDescription className="mt-1 text-sm text-muted-foreground">{product.name}</SheetDescription>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {product.fit_note ? (
            <p className="flex flex-col gap-1 text-base text-foreground">
              <span className="tracking-label text-[0.7rem] uppercase text-muted-foreground">Fit</span>
              {product.fit_note}
            </p>
          ) : null}
          <div className="relative overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border">
                  {chart.columns.map((c, i) => (
                    <th
                      key={i}
                      scope="col"
                      className={cn("tracking-label py-3 pr-4 text-left text-[0.7rem] font-normal whitespace-nowrap uppercase text-muted-foreground", i === 0 && "sticky left-0 bg-popover")}
                    >
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chart.rows.map((r, ri) => (
                  <tr key={ri} className="border-b border-border last:border-b-0">
                    {r.map((cell, ci) => (
                      <td key={ci} className={cn("py-3 pr-4 whitespace-nowrap tabular-nums text-foreground", ci === 0 && "sticky left-0 bg-popover")}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {chart.note ? (
            <p className="flex flex-col gap-1 text-sm text-muted-foreground">
              <span className="tracking-label text-[0.7rem] uppercase">How to measure</span>
              {chart.note}
            </p>
          ) : null}
          {guidePage ? (
            <Link href="/pages/size-guide" onClick={() => setOpen(false)} className={QUIET_LINK}>
              The full size guide
            </Link>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
