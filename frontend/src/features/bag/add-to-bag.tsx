"use client";

import { type ReactNode, type RefObject, useRef } from "react";

import { SOLID_BUTTON } from "@/components/shared/solid-button";
import { setHeaderAway } from "@/lib/header-away";
import { cn } from "@/lib/utils";

import { useBagActions } from "./bag-provider";
import { ButtonIcon } from "@/components/shared/button-icon";

type Props = {
  /** The chosen size, or null while none is chosen. */
  variantId: string | null;
  /** True when the chosen size has none left (Ready to ship only). */
  soldOut: boolean;
  /** The button's words and its words while adding: Reserve yours on a piece in a batch. */
  label?: string;
  pending?: string;
  /** Draws the product page's bar around a smaller copy of the button; `own` is around the page's own one. */
  bar?: (own: RefObject<HTMLDivElement | null>, button: ReactNode) => ReactNode;
};

/**
 * Add to bag for a Pre-order or Ready to ship piece. It asks for a size first, says when a size has sold out, and on
 * success the bag opens with the piece in it. A refusal from the store is shown under the button in plain words. The
 * page's button and its copy in the bar are one action, so a piece on its way is never added twice.
 */
export function AddToBag({ variantId, soldOut, label: words = "Add to bag", pending = "Adding", bar }: Props) {
  const { add } = useBagActions();
  const own = useRef<HTMLDivElement>(null);
  const label = soldOut ? "Sold out" : variantId ? (add.isPending ? pending : words) : "Choose a size";
  // A refusal is about the size it was given for, never the one picked since.
  const refusal = add.isError && add.variables.variant === variantId ? add.error.message : "";
  const button = (slim: boolean) => (
    <div className={cn("flex flex-col gap-3", slim && "shrink-0 items-end gap-1.5")}>
      <button
        type="button"
        disabled={!variantId || soldOut || add.isPending}
        aria-busy={add.isPending}
        onClick={(e) =>
          variantId &&
          add.mutate(
            { variant: variantId, quantity: 1, from: e.currentTarget },
            // The season's light brings a computer's header back over the bar: it leaves again, so the refusal is read.
            { onError: () => slim && setHeaderAway(true) },
          )
        }
        className={cn(SOLID_BUTTON, slim && "h-11 w-auto px-5 whitespace-nowrap v2:h-11")}
      >
        <ButtonIcon label={label} />
        {label}
      </button>
      {refusal ? (
        // Said aloud once, by the page's own.
        <p role={slim ? undefined : "alert"} className={cn("text-sm text-foreground", slim && "max-w-48 text-right text-xs text-pretty transition-opacity duration-300 ease-snap starting:opacity-0 sm:max-w-sm")}>
          {refusal}
        </p>
      ) : null}
    </div>
  );
  return (
    <>
      <div ref={own}>{button(false)}</div>
      {bar && !soldOut ? bar(own, button(true)) : null}
    </>
  );
}
