"use client";

import type { ReactNode } from "react";

import { ButtonIcon } from "@/components/shared/button-icon";
import { Markdown } from "@/components/shared/markdown";
import { NOTE, TEXT_BUTTON } from "@/components/shared/solid-button";
import { PreorderPromise } from "@/features/products/preorder-promise";
import type { Address } from "@/lib/api/checkout";
import type { CheckoutWords } from "@/lib/checkout-words";
import { formatPrice } from "@/lib/format/price";

import { GiftChoice } from "./gift-choice";
import { minutesAndSeconds } from "./use-pay-again";

/** The gift choice as the checkout keeps it (U7). */
export type GiftState = { on: boolean; note: string; setOn: (on: boolean) => void; setNote: (note: string) => void };

/**
 * Checkout's Pay step: where it goes, the gift choice (U7), the total, why Pay waits, the pre-order promise, Pay and
 * the three reassurances. Split from the checkout view, which keeps the state and the payment itself.
 */
export function PayStep({
  stepped,
  chosenAddress,
  busy,
  onChangeAddress,
  total,
  waitLeft,
  problem,
  preorder,
  payButton,
  saveFirst,
  words,
  gift,
}: {
  stepped: boolean;
  chosenAddress: Address | undefined;
  busy: boolean;
  onChangeAddress: () => void;
  total: number;
  waitLeft: number;
  problem: string;
  preorder: boolean;
  payButton: ReactNode;
  saveFirst: boolean;
  words: CheckoutWords;
  gift: GiftState;
}) {
  return (
    <>
      {/* Where it goes, in one line, so the address is looked over once more before paying. */}
      {stepped && chosenAddress ? (
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="text-sm text-pretty text-muted-foreground">
            Delivering to <span className="text-foreground">{chosenAddress.full_name}</span>, {chosenAddress.city} {chosenAddress.pincode}
          </p>
          <button type="button" className={TEXT_BUTTON} aria-label="Change the address" disabled={busy} onClick={onChangeAddress}>
            <ButtonIcon label="Change" />
            Change
          </button>
        </div>
      ) : null}
      <GiftChoice gift={gift.on} note={gift.note} line={words.gift_line} disabled={busy} onGift={gift.setOn} onNote={gift.setNote} />
      {/* The new store shows the total once: on the Pay button, in the order card and, on a phone, in the bar. */}
      {stepped ? null : (
        <p className="flex items-baseline justify-between text-base text-foreground">
          <span>Total</span>
          <span className="font-display text-4xl tabular-nums">
            {formatPrice(total)}
          </span>
        </p>
      )}
      {waitLeft > 0 ? (
        <p
          role="status"
          className={`${NOTE} text-sm text-pretty text-foreground`}
        >
          You have checkouts still open. You can pay again in{" "}
          <span aria-live="off" className="tabular-nums">
            {minutesAndSeconds(waitLeft)}
          </span>
          .
        </p>
      ) : null}
      {problem ? (
        <p
          role="alert"
          className={`${NOTE} text-sm text-pretty text-foreground`}
        >
          {problem}
        </p>
      ) : null}
      {/* The pre-order promise (U6), when the bag holds a piece from a batch. */}
      {preorder ? <PreorderPromise /> : null}
      <div className="hidden flex-col gap-3 md:flex">
        {payButton}
        <p className="text-center text-sm text-muted-foreground">
          {words.pay_line}
        </p>
      </div>
      {saveFirst ? (
        <p className="text-sm text-muted-foreground">
          Save or cancel the address first.
        </p>
      ) : null}
      <ul className="grid list-none gap-5 sm:grid-cols-3 sm:gap-6 md:grid-cols-1 xl:grid-cols-3">
        {([1, 2, 3] as const).map((n) => (
          <li
            key={n}
            className="border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground"
          >
            <p className="mb-1 font-medium text-foreground">
              {words[`note${n}_title`]}
            </p>
            <Markdown text={words[`note${n}_line`]} />
          </li>
        ))}
      </ul>
    </>
  );
}
