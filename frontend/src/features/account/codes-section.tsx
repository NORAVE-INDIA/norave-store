import Link from "next/link";

import type { OrderLine } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";

/** The orders a code's use counts on, as the store counts them: paid and not cancelled, returned or refunded. */
const COUNTED = new Set(["paid", "packed", "shipped", "delivered"]);

/** The most orders Your orders reads; past it, Your codes says it shows the latest ones only. */
const LISTED = 50;

/**
 * Your codes (Phase 7, step 7e3): the redeem codes this shopper used, each with the order it came with and what it
 * saved, newest first. Codes are never given to a person, so only codes already used can be listed; an order that was
 * undone says its use went back.
 */
export function CodesSection({ orders }: { orders: OrderLine[] }) {
  const used = orders.filter((o) => o.code !== "");
  const latest = orders.length >= LISTED ? <p className="text-sm text-muted-foreground">From your latest {LISTED} orders.</p> : null;
  if (used.length === 0) {
    return (
      <>
        <p className="text-sm text-pretty text-muted-foreground">No codes used yet. A code you use at checkout shows here with its order.</p>
        {latest}
      </>
    );
  }
  return (
    <>
    <ul className="flex list-none flex-col divide-y divide-border border-y border-border">
      {used.map((o) => (
        <li key={o.number}>
          <Link
            href={`/orders/${o.number}`}
            className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4 transition-opacity duration-(--duration-base) hover:opacity-70"
          >
            <span className="flex min-w-0 flex-col gap-1">
              <span className="w-fit rounded-full border border-foreground/60 px-2.5 py-0.5 text-sm font-medium tracking-wide text-foreground">{o.code}</span>
              <span className="text-sm text-muted-foreground">
                {o.number} · {formatInstantDay(o.placed_at)}
                {o.test ? " · Test order" : ""}
              </span>
            </span>
            <span className="text-right text-sm text-muted-foreground">
              {!COUNTED.has(o.status) ? (
                "The order was undone, so this use does not count"
              ) : o.discount_paise > 0 ? (
                <>
                  Saved <span className="tabular-nums text-foreground">{formatPrice(o.discount_paise)}</span>
                </>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
    {latest}
    </>
  );
}
