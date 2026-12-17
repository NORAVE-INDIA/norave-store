import Link from "next/link";

import { FIELD_LABEL, OUTLINE_BUTTON, STATE_LABEL } from "@/components/shared/solid-button";
import { type OrderLine, orderState, orderTotalWords } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { cn } from "@/lib/utils";

import { PiecePhoto } from "./order-steps";
import { ledgerLine } from "./order-words";
import { ButtonIcon } from "@/components/shared/button-icon";

const ACTION = cn(OUTLINE_BUTTON, "min-h-11 md:w-48");

/**
 * One order on the ledger of Your orders (S10a1-2): a spaced header (placed, total, order, pieces), its state in a
 * sentence, then each piece with its photo, and the order's actions beside the first piece. Cancel is never offered
 * here: it lives on the order page, where the shopper sees what they would give up first.
 */
export function LedgerOrder({ order: o }: { order: OrderLine }) {
  const gone = o.status === "cancelled" || o.status === "refunded" || o.refund !== "";
  const facts: [string, React.ReactNode][] = [
    ["Placed", formatInstantDay(o.placed_at)],
    ["Total", <span key="t" className="tabular-nums">{orderTotalWords(o)}</span>],
    ["Order", <Link key="o" href={`/orders/${o.number}`} className="underline decoration-current/40 underline-offset-4 hover:decoration-current">{o.number}</Link>],
    ["Pieces", String(o.pieces)],
  ];
  return (
    <article className="border-t border-border py-8 v2:mt-4 v2:rounded-card v2:border-t-0 v2:bg-card v2:p-6">
      <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-12">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1">
            <dt className={FIELD_LABEL}>{label}</dt>
            <dd className="text-sm text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 flex items-center gap-2.5">
        <span aria-hidden className={cn("size-2 rounded-full", gone ? "border border-muted-foreground" : "bg-foreground v2:bg-highlight-fill")} />
        <span className={STATE_LABEL}>{orderState(o.status, o.refund, o.cancel_requested_at !== null)}</span>
        {o.test ? <span className={FIELD_LABEL}>· Test order</span> : null}
      </p>
      <p className={cn("mt-1 text-sm", gone ? "text-muted-foreground" : "text-foreground")}>{ledgerLine(o)}</p>
      <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:gap-10">
        <ul className="flex list-none flex-col gap-4">
          {o.items.map((p, i) => (
            <li key={`${p.name}-${p.size}-${i}`} className="flex items-start gap-4">
              <PiecePhoto image={p.image} name={p.name} sizes="80px" faded={gone} className="w-20" />
              <div className="min-w-0 pt-1">
                <p className="font-luxe text-lg text-ink">{p.name}</p>
                <p className="text-sm text-muted-foreground">
                  {[p.size, p.colour, p.quantity > 1 ? `${p.quantity} pieces` : ""].filter(Boolean).join(" · ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <Link href={`/orders/${o.number}`} className={ACTION}>
            <ButtonIcon label={o.status === "shipped" ? "Track your order" : "See your order"} />
            {o.status === "shipped" ? "Track your order" : "See your order"}
          </Link>
          {o.invoice_number ? (
            // A file to save, so a plain link and not a page change.
            <a href={`/orders/${o.number}/invoice`} download className={ACTION}>
              <ButtonIcon label="Download invoice" />
              Download invoice
            </a>
          ) : null}
          <Link href={`/orders/${o.number}#buy-again`} className={ACTION}>
            <ButtonIcon label="Buy again" />
            Buy again
          </Link>
        </div>
      </div>
    </article>
  );
}
