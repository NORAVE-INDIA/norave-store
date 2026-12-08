"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Bell, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { ProductImage } from "@/components/shared/product-image";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useBagActions, useBagUi } from "@/features/bag/bag-provider";
import { NotifyBlock } from "@/features/notify/notify-block";
import type { Product, ProductCard as Card } from "@/lib/api/products";
import type { NotifyWords } from "@/lib/notify-defaults";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { ROUND } from "../look";
import { QuickPurchase } from "../product/purchase";
import { useSheetHistory } from "../sheet-history";

export type Quick = { product: Product; notify: NotifyWords };

/** The piece as the quick sheet needs it, from the store's own route (already checked there), kept 30 seconds. */
export const quickQuery = (slug: string) => ({
  queryKey: ["quick", slug],
  staleTime: 30_000,
  queryFn: async (): Promise<Quick> => {
    const r = await fetch(`/api/products/${slug}`);
    if (!r.ok) throw new Error("The piece could not load.");
    return (await r.json()) as Quick;
  },
});

/** The button's words by how the piece is sold. */
const WORDS = { ready: "Add to bag", preorder: "Reserve yours", notify: "Notify me" } as const;

/** The one size a ready piece has, when it is in stock, so the tap can add it at once. */
function onlySize(p: Product): string | null {
  const [only, ...more] = p.variants;
  return p.sell_state === "ready" && only && more.length === 0 && only.stock !== "sold_out" ? only.id : null;
}

/**
 * The card's one button in the new store (Phase 19f4): Add to bag, Reserve yours or Notify me, round on the photo
 * under the heart. A ready piece with one size in stock goes into the bag at once; anything else opens a quick sheet
 * with the product page's own purchase block (sizes, the batch, the join), up from the bottom on a phone and from the
 * right on a computer. Back, Esc, the cross or a tap outside close it, and it closes by itself when the bag opens.
 * When the piece cannot load, the tap opens its page instead. A sold out piece has no button.
 */
export function QuickAdd({ card }: { card: Card }) {
  const client = useQueryClient();
  const router = useRouter();
  const { add } = useBagActions();
  const { open: bagOpen } = useBagUi();
  const { open, onOpenChange, leave } = useSheetHistory();
  const [quick, setQuick] = useState<Quick | null>(null);
  const [busy, setBusy] = useState(false);
  const words = WORDS[card.sell_state];

  // The bag opening (after Add to bag in the sheet) takes the sheet's place.
  useEffect(() => {
    if (bagOpen && open) onOpenChange(false);
  }, [bagOpen, open, onOpenChange]);

  const warm = () => void client.prefetchQuery(quickQuery(card.slug));
  const tap = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const got = await client.fetchQuery(quickQuery(card.slug));
      const only = onlySize(got.product);
      if (only) add.mutate({ variant: only, quantity: 1 });
      else {
        setQuick(got);
        onOpenChange(true);
      }
    } catch {
      // Its page says the rest, whatever the trouble was.
      router.push(`/products/${card.slug}`);
    } finally {
      setBusy(false);
    }
  };

  if (card.stock === "sold_out") return null;
  const Icon = card.sell_state === "notify" ? Bell : Plus;
  return (
    <>
      <button
        type="button"
        aria-label={`${words}, ${card.name}`}
        aria-busy={busy || add.isPending || undefined}
        onPointerEnter={warm}
        onFocus={warm}
        onClick={tap}
        className={cn(ROUND, "size-11 aria-busy:animate-pulse")}
      >
        <Icon aria-hidden strokeWidth={1.75} className="size-4.5" />
      </button>
      {quick ? <QuickSheet quick={quick} open={open} onOpenChange={onOpenChange} onLeave={leave} /> : null}
    </>
  );
}

type SheetProps = { quick: Quick; open: boolean; onOpenChange: (open: boolean) => void; onLeave: () => void };

function QuickSheet({ quick, open, onOpenChange, onLeave }: SheetProps) {
  const wide = useWide();
  const { product, notify } = quick;
  const photo = product.images[0];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={wide ? "right" : "bottom"}
        className={cn("gap-0 overflow-y-auto border-0 bg-card p-0", wide ? "w-full rounded-l-card sm:max-w-md" : "max-h-[88dvh] rounded-t-card")}
      >
        <div className="flex items-center gap-4 border-b border-border px-5 pt-5 pb-4 pr-16">
          {photo ? (
            <div className="size-16 shrink-0 overflow-hidden rounded-inner bg-surface">
              <ProductImage image={{ ...photo, alt: "" }} sizes="64px" className="size-full object-cover" />
            </div>
          ) : null}
          <div className="grid min-w-0 gap-1">
            <SheetTitle className="font-display text-xl leading-snug text-balance text-foreground">{product.name}</SheetTitle>
            {/* Takes the sheet's step in the history, so Back from the page returns to the grid, not to the sheet. */}
            <Link href={`/products/${product.slug}`} replace onClick={onLeave} className="-mx-1.5 inline-flex min-h-11 items-center self-start rounded-full px-1.5 text-sm text-muted-foreground underline decoration-current/40 underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              See the whole piece
            </Link>
          </div>
        </div>
        <div className="px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <QuickPurchase product={product} notifySlot={<NotifyBlock list={{ kind: "product", slug: product.slug }} words={notify} />} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
