"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Bell, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useBagActions, useBagUi } from "@/features/bag/bag-provider";
import { stockToShow } from "@/features/products/stock-label";
import type { Product, ProductCard as Card } from "@/lib/api/products";
import type { NotifyWords } from "@/lib/notify-defaults";
import { cn } from "@/lib/utils";

import { ROUND } from "../look";
import { useSheetHistory } from "../sheet-history";

export type Quick = { product: Product; notify: NotifyWords };

// The sheet (the purchase block and the Markdown it needs) loads only when a shopper reaches for a button: hovering or
// focusing it starts the download, and a tap waits for it together with the piece, so the sheet never opens empty.
const loadSheet = () => import("./quick-sheet");
const QuickSheet = dynamic(() => loadSheet().then((m) => m.QuickSheet));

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
/** A sold out ready piece: its sheet takes the join to hear when a size is back (G3). */
const BACK = "Tell me when it is back";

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
 * When the piece cannot load, the tap opens its page instead. A sold out piece shows the bell, to hear when it is back.
 */
export function QuickAdd({ card }: { card: Pick<Card, "slug" | "name" | "sell_state" | "stock"> }) {
  const client = useQueryClient();
  const router = useRouter();
  const { add } = useBagActions();
  const { open: bagOpen, setOpen: openBag, setProblem } = useBagUi();
  const { open, onOpenChange, leave } = useSheetHistory();
  const [quick, setQuick] = useState<Quick | null>(null);
  const [busy, setBusy] = useState(false);
  // Focus comes back here when the sheet closes: its step back in the history otherwise leaves it on another button.
  const button = useRef<HTMLButtonElement>(null);
  // Set when the sheet's link to the full page closes it: that page takes over, so focus stays where it is.
  const leaving = useRef(false);
  const gone = stockToShow(card.sell_state, card.stock) === "sold_out";
  const words = gone ? BACK : WORDS[card.sell_state];

  // The bag opening (after Add to bag in the sheet) takes the sheet's place.
  useEffect(() => {
    if (bagOpen && open) onOpenChange(false);
  }, [bagOpen, open, onOpenChange]);

  const warm = () => {
    void client.prefetchQuery(quickQuery(card.slug));
    void loadSheet().catch(() => {});
  };
  const tap = async () => {
    if (busy || add.isPending) return;
    setBusy(true);
    try {
      const [got] = await Promise.all([client.fetchQuery(quickQuery(card.slug)), loadSheet()]);
      const only = onlySize(got.product);
      if (only) {
        const refused = (e: Error) => {
          // There is no room on a card for the store's words, so the bag opens and says them.
          setProblem(e.message);
          openBag(true);
        };
        add.mutate({ variant: only, quantity: 1, from: button.current }, { onError: refused });
      } else {
        setQuick(got);
        leaving.current = false;
        onOpenChange(true);
      }
    } catch {
      // Its page says the rest, whatever the trouble was.
      router.push(`/products/${card.slug}`);
    } finally {
      setBusy(false);
    }
  };

  const Icon = gone || card.sell_state === "notify" ? Bell : Plus;
  return (
    <>
      <button
        ref={button}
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
      {quick ? (
        <QuickSheet
          quick={quick}
          open={open}
          onOpenChange={onOpenChange}
          onLeave={() => {
            leaving.current = true;
            leave();
          }}
          finalFocus={() => (bagOpen || leaving.current ? false : button.current)}
        />
      ) : null}
    </>
  );
}
