"use client";

import { useState } from "react";

import { OUTLINE_BUTTON } from "@/components/shared/solid-button";
import { useBagActions } from "@/features/bag/bag-provider";
import type { OrderPage } from "@/lib/api/checkout";
import { cn } from "@/lib/utils";
import { ButtonIcon } from "@/components/shared/button-icon";

/** What Buy again says once it is done, counted in pieces, when not every piece could go in the bag. */
export function buyAgainNote(added: number, wanted: number): string {
  if (added === wanted) return "";
  if (added === 0) return "These pieces could not be added just now. They may have sold out.";
  return `${added} of ${wanted} ${wanted === 1 ? "piece was" : "pieces were"} added. The rest are not on sale just now.`;
}

/**
 * Buy again (S10a1-2): puts the order's pieces that are on sale today back in the bag, in the same sizes and
 * numbers, at today's price, and opens the bag. Pieces no longer on sale are named as such, never added silently.
 * Shown only once the order is delivered: buying again what has not arrived yet makes no sense.
 */
export function BuyAgain({ lines }: { lines: OrderPage["lines"] }) {
  const { add } = useBagActions();
  const ready = lines.filter((l) => l.buyable && l.variant_id);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  if (ready.length === 0) {
    return <p className="text-sm text-muted-foreground">These pieces are not on sale just now.</p>;
  }
  const go = async () => {
    setBusy(true);
    setNote("");
    let added = 0;
    // One at a time: the bag takes its changes in turn, and the last answer is what the drawer shows.
    for (const l of ready) {
      try {
        await add.mutateAsync({ variant: l.variant_id, quantity: l.quantity });
        added += l.quantity;
      } catch {
        // Sold out since the page loaded: counted as not added and said below.
      }
    }
    setBusy(false);
    setNote(buyAgainNote(added, lines.reduce((n, l) => n + l.quantity, 0)));
  };
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={go} disabled={busy} className={cn(OUTLINE_BUTTON, "sm:w-auto")}>
        <ButtonIcon label={busy ? "Adding" : "Buy again"} />
        {busy ? "Adding" : "Buy again"}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-foreground">
        {note}
      </p>
    </div>
  );
}
