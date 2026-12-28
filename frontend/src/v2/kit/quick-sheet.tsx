"use client";

import Link from "next/link";

import { ProductImage } from "@/components/shared/product-image";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { NotifyBlock, sizeWait } from "@/features/notify/notify-block";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { QuickPurchase } from "../product/purchase";
import type { Quick } from "./quick-add";

type SheetProps = {
  quick: Quick;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLeave: () => void;
  /** Where focus goes when it closes: the card's button, or nowhere when the bag takes its place. */
  finalFocus: React.ComponentProps<typeof SheetContent>["finalFocus"];
};

/**
 * The card's quick sheet: the piece's photo and name, a way to its page, and the product page's own purchase block.
 * Its own file, loaded only when a shopper reaches for a card's button (quick-add.tsx), so a page of cards never
 * carries the purchase block and the Markdown it needs before anyone opens one.
 */
export function QuickSheet({ quick, open, onOpenChange, onLeave, finalFocus }: SheetProps) {
  const wide = useWide();
  const { product, notify } = quick;
  const photo = product.images[0];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={wide ? "right" : "bottom"}
        finalFocus={finalFocus}
        className={cn("gap-0 overflow-y-auto border-0 bg-card p-0", wide ? "w-full rounded-l-card sm:max-w-md" : "max-h-[88dvh] rounded-t-card")}
      >
        <div className="flex items-center gap-4 border-b border-border px-5 pt-5 pb-4 pr-16">
          {photo ? (
            <div className="size-16 shrink-0 overflow-hidden rounded-inner bg-surface">
              <ProductImage image={{ ...photo, alt: "" }} sizes="64px" className="size-full object-cover" />
            </div>
          ) : null}
          <div className="grid min-w-0 gap-1">
            <SheetTitle className="font-luxe text-xl leading-snug text-balance text-foreground">{product.name}</SheetTitle>
            {/* Takes the sheet's step in the history, so Back from the page returns to the grid, not to the sheet. A
                click that opens a new tab keeps this page as it is, so the sheet stays open. */}
            <Link
              href={`/products/${product.slug}`}
              replace
              onClick={(e) => {
                if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) onLeave();
              }}
              className="-mx-1.5 inline-flex min-h-11 items-center self-start rounded-full px-1.5 text-sm text-muted-foreground underline decoration-current/40 underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              See the whole piece
            </Link>
          </div>
        </div>
        <div className="px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <QuickPurchase product={product} notifySlot={<NotifyBlock list={{ kind: "product", slug: product.slug }} words={notify} />} sizeWait={sizeWait(notify)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
