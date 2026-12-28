"use client";

import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useId, useState } from "react";

import { ButtonIcon } from "@/components/shared/button-icon";
import { TEXT_BUTTON } from "@/components/shared/solid-button";
import type { BagOffer } from "@/lib/api/bag";
import { formatPrice } from "@/lib/format/price";
import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** What one code would do for this bag, in one sentence. */
function OfferLine({ offer }: { offer: BagOffer }) {
  const code = <span className="font-medium tracking-wide text-foreground">{offer.code}</span>;
  if (offer.short_paise > 0) {
    return (
      <>
        Add {formatPrice(offer.short_paise)} more to use {code}
        {offer.first_order ? " on your first order" : ""}
      </>
    );
  }
  return (
    <>
      {code} saves you <span className="tabular-nums text-foreground">{formatPrice(offer.saves_paise)}</span>
      {offer.first_order ? " on your first order" : ""}
    </>
  );
}

/**
 * The codes a shopper may use on this bag, found by the store so nobody has to know them (G2): the best one with one
 * tap to use it, the rest folded away. One code works on an order, so with a code in use only a better one comes here,
 * and using it takes the other's place. Never put on without a tap. Drawn inside the code box's LazyMotion.
 */
export function CodeOffers({ offers, swap, busy, onUse }: { offers: BagOffer[]; swap: boolean; busy: boolean; onUse: (code: string) => void }) {
  const still = useReducedMotion();
  const [more, setMore] = useState(false);
  const id = useId();
  const rest = offers.length - 1;
  const shown = more ? offers : offers.slice(0, 1);
  const word = swap ? "Use instead" : "Use";
  const fold = {
    initial: { height: 0, opacity: 0 },
    animate: { height: "auto", opacity: 1, transition: { duration: still ? 0 : duration.base, ease } },
    exit: { height: 0, opacity: 0, transition: { duration: still ? 0 : duration.fast, ease } },
  };
  return (
    <AnimatePresence initial={false}>
      {offers.length > 0 ? (
        <m.div key="offers" className="overflow-hidden" {...fold}>
          <ul id={id} aria-label="Codes for this bag" className="flex list-none flex-col">
            <AnimatePresence initial={false}>
              {shown.map((o) => (
                <m.li key={o.code} className="overflow-hidden" {...fold}>
                  <div className="flex min-h-11 items-center justify-between gap-4 py-1">
                    <p className="min-w-0 text-sm text-pretty text-muted-foreground">
                      <OfferLine offer={o} />
                    </p>
                    {o.short_paise > 0 ? null : (
                      <button type="button" disabled={busy} onClick={() => onUse(o.code)} aria-label={`${word} the code ${o.code}`} className={cn(TEXT_BUTTON, "shrink-0 text-foreground")}>
                        <ButtonIcon label={word} />
                        {word}
                      </button>
                    )}
                  </div>
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
          {rest > 0 ? (
            <button type="button" aria-expanded={more} aria-controls={id} onClick={() => setMore((x) => !x)} className={TEXT_BUTTON}>
              <ButtonIcon label={more ? "Show fewer codes" : "Show more codes"} />
              {more ? "Show fewer codes" : rest === 1 ? "Show 1 more code" : `Show ${rest} more codes`}
            </button>
          ) : null}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
