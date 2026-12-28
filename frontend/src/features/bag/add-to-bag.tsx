"use client";

import { SOLID_BUTTON } from "@/components/shared/solid-button";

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
};

/**
 * Add to bag for a Pre-order or Ready to ship piece. It asks for a size first, says when a size has sold out, and on
 * success the bag opens with the piece in it. A refusal from the store is shown under the button in plain words.
 */
export function AddToBag({ variantId, soldOut, label: words = "Add to bag", pending = "Adding" }: Props) {
  const { add } = useBagActions();
  const label = soldOut ? "Sold out" : variantId ? (add.isPending ? pending : words) : "Choose a size";
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        disabled={!variantId || soldOut || add.isPending}
        aria-busy={add.isPending}
        onClick={(e) => variantId && add.mutate({ variant: variantId, quantity: 1, from: e.currentTarget })}
        className={SOLID_BUTTON}
      >
        <ButtonIcon label={label} />
        {label}
      </button>
      {add.isError ? (
        <p role="alert" className="text-sm text-foreground">
          {add.error.message}
        </p>
      ) : null}
    </div>
  );
}
