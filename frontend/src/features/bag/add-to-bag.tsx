"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";

import { OUTLINE_BUTTON, SOLID_BUTTON } from "@/components/shared/solid-button";
import { setHeaderAway } from "@/lib/header-away";
import { cn } from "@/lib/utils";

import { type BagPiece, useBagActions } from "./bag-provider";
import { ButtonIcon } from "@/components/shared/button-icon";

type Props = {
  /** The chosen size, or null while none is chosen. */
  variantId: string | null;
  /** True when the chosen size has none left (Ready to ship only). */
  soldOut: boolean;
  /** The button's words and its words while adding: Reserve yours on a piece in a batch. */
  label?: string;
  pending?: string;
  /** Puts Buy now beside the button, for this piece: straight to checkout, with whatever else the bag holds. */
  buyNow?: BagPiece;
  /** Draws the product page's bar around a smaller copy of the button; `own` is around the page's own one. */
  bar?: (own: HTMLDivElement | null, button: ReactNode) => ReactNode;
};

/**
 * Add to bag for a Pre-order or Ready to ship piece. It asks for a size first, says when a size has sold out, and on
 * success the bag opens with the piece in it. A refusal from the store is shown under the button in plain words. The
 * page's button, its copy in the bar and Buy now share one action, so a piece on its way is never added twice.
 */
export function AddToBag({ variantId, soldOut, label: words = "Add to bag", pending = "Adding", buyNow, bar }: Props) {
  const { add } = useBagActions();
  const router = useRouter();
  // Buy now keeps working until checkout is on the screen.
  const [leaving, leave] = useTransition();
  const [own, setOwn] = useState<HTMLDivElement | null>(null);
  const buying = leaving || (add.isPending && add.variables.buy !== undefined);
  const busy = add.isPending || leaving;
  const label = soldOut ? "Sold out" : variantId ? (add.isPending && !buying ? pending : words) : "Choose a size";
  // A refusal is about the size it was given for, never the one picked since.
  const refusal = add.isError && add.variables.variant === variantId ? add.error.message : "";
  const action = (slim: boolean) => (
    <button
      type="button"
      disabled={!variantId || soldOut || busy}
      aria-busy={add.isPending && !buying}
      onClick={(e) =>
        variantId &&
        add.mutate(
          { variant: variantId, quantity: 1, from: e.currentTarget },
          // The season's light brings a computer's header back over the bar: it leaves again, so the refusal is read.
          { onError: () => slim && setHeaderAway(true) },
        )
      }
      className={cn(SOLID_BUTTON, slim ? "h-11 w-auto px-5 whitespace-nowrap v2:h-11" : buyNow && "px-4")}
    >
      <ButtonIcon label={label} />
      {label}
    </button>
  );
  const nowLabel = buying ? "Opening" : "Buy now";
  // Said aloud once, by the page's own.
  const said = (slim: boolean) =>
    refusal ? (
      <p role={slim ? undefined : "alert"} className={cn("text-sm text-foreground", slim && "max-w-48 text-right text-xs text-pretty transition-opacity duration-300 ease-snap starting:opacity-0 sm:max-w-sm")}>
        {refusal}
      </p>
    ) : null;
  const slim = (
    <div className="flex shrink-0 flex-col items-end gap-1.5">
      {action(true)}
      {said(true)}
    </div>
  );
  return (
    <>
      <div ref={setOwn} className="flex flex-col gap-3">
        <div className="grid auto-cols-fr grid-flow-col gap-3">
          {action(false)}
          {buyNow && !soldOut ? (
            <button
              type="button"
              disabled={!variantId || busy}
              aria-busy={buying}
              onClick={() =>
                variantId && add.mutate({ variant: variantId, quantity: 1, buy: buyNow }, { onSuccess: () => leave(() => router.push("/checkout")) })
              }
              className={cn(OUTLINE_BUTTON, "px-4")}
            >
              <ButtonIcon label={nowLabel} />
              {nowLabel}
            </button>
          ) : null}
        </div>
        {said(false)}
      </div>
      {bar && !soldOut ? bar(own, slim) : null}
    </>
  );
}
