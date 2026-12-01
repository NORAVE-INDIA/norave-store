import { OUTLINE_BUTTON } from "@/components/shared/solid-button";
import { type OrderPage, orderState, pieceNumber } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";

/** What happens next, for the state the order is in. */
function nextLine(o: OrderPage): string {
  if (o.refund === "processed" || o.status === "refunded") return "Your money has been sent back to the way you paid. Banks usually show it within 5 to 7 working days.";
  if (o.refund) return "This order is cancelled and your money is on its way back to the way you paid. We email you when it is sent.";
  switch (o.status) {
    case "paid":
      return "We email you when your order leaves us, with the courier and the tracking number.";
    case "packed":
      return "Your order is packed. We email you when it leaves us, with the courier and the tracking number.";
    case "shipped":
      return o.shipped_at ? `Your order left us on ${formatInstantDay(o.shipped_at)} and is with the courier.` : "Your order is with the courier.";
    case "delivered":
      return o.delivered_at ? `Delivered on ${formatInstantDay(o.delivered_at)}. We hope you love it.` : "Your order was delivered. We hope you love it.";
    default:
      return "";
  }
}

/**
 * One order: its state, each line with its promise (and its piece number for a pre-order), the totals and, for its
 * owner, the address it goes to. Track your order shows it without the address.
 */
export function OrderView({ order }: { order: OrderPage }) {
  const next = nextLine(order);
  const a = order.address;
  return (
    <div className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-16">
      <div className="flex flex-col gap-10">
        <div className="flex flex-col gap-2 border-t border-border pt-6">
          <p className="tracking-label text-xs uppercase text-muted-foreground">{orderState(order.status, order.refund)}</p>
          {next ? <p className="text-base text-pretty text-foreground">{next}</p> : null}
          {order.courier || order.tracking_number ? (
            <p className="text-sm text-muted-foreground">{[order.courier, order.tracking_number && `Tracking number ${order.tracking_number}`].filter(Boolean).join(", ")}</p>
          ) : null}
          {order.tracking_url && order.status === "shipped" ? (
            // The courier's own page, so it opens apart from the store.
            <a href={order.tracking_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center self-start border border-foreground px-5 text-[0.7rem] tracking-label uppercase text-foreground transition-colors hover:bg-foreground hover:text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">
              Track your parcel
            </a>
          ) : null}
          {order.test ? <p className="mt-2 self-start border border-foreground px-3 py-1 text-[0.7rem] tracking-label uppercase text-foreground">Test order</p> : null}
        </div>
        <ul className="flex list-none flex-col divide-y divide-border border-t border-border">
          {order.lines.map((l, i) => (
            <li key={`${l.name}-${l.size}-${i}`} className="flex flex-col gap-1 py-5">
              <p className="flex items-baseline justify-between gap-4 text-base text-foreground">
                <span className="min-w-0">{l.name}</span>
                <span className="shrink-0 tabular-nums">{formatPrice(l.total_paise)}</span>
              </p>
              <p className="text-sm text-muted-foreground">{[l.size, l.colour, l.quantity > 1 ? `${l.quantity} pieces` : ""].filter(Boolean).join(" · ")}</p>
              {l.preorder && l.piece_numbers.length > 0 ? (
                <p className="text-sm text-foreground">
                  {l.piece_numbers.length === 1 ? "Piece" : "Pieces"} {l.piece_numbers.map(pieceNumber).join(", ")}
                  {l.batch_number ? ` of Batch ${pieceNumber(l.batch_number)}` : ""}
                </p>
              ) : null}
              <p className="text-sm text-muted-foreground">{l.promise}</p>
            </li>
          ))}
        </ul>
      </div>
      <aside className="flex flex-col gap-8 md:sticky md:top-28 md:self-start">
        <div className="flex flex-col gap-2 border-t border-border pt-6 text-sm">
          <p className="flex justify-between text-muted-foreground">
            <span>Placed</span>
            <span>{formatInstantDay(order.placed_at)}</span>
          </p>
          <p className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatPrice(order.subtotal_paise)}</span>
          </p>
          <p className="flex justify-between text-muted-foreground">
            <span>Delivery</span>
            <span>{order.delivery_paise > 0 ? formatPrice(order.delivery_paise) : "Free"}</span>
          </p>
          <p className="flex justify-between text-base text-foreground">
            <span>Paid</span>
            <span className="tabular-nums">{formatPrice(order.total_paise)}</span>
          </p>
        </div>
        {order.invoice_number ? (
          <div className="flex flex-col gap-3 border-t border-border pt-6">
            <p className="tracking-label text-xs uppercase text-muted-foreground">Tax invoice</p>
            <p className="text-sm text-muted-foreground">
              Invoice <span className="text-foreground tabular-nums">{order.invoice_number}</span>, with the GST you paid.
            </p>
            {/* A file to save, so a plain link and not a page change. */}
            <a href={`/orders/${order.number}/invoice`} download className={OUTLINE_BUTTON}>
              Download invoice
            </a>
          </div>
        ) : null}
        {a ? (
          <div className="flex flex-col gap-2 border-t border-border pt-6">
            <p className="tracking-label text-xs uppercase text-muted-foreground">Delivering to</p>
            <p className="flex flex-col text-sm leading-relaxed text-muted-foreground">
              <span className="text-base text-foreground">{a.name}</span>
              <span>{[a.line1, a.line2].filter(Boolean).join(", ")}</span>
              {a.landmark ? <span>Near {a.landmark}</span> : null}
              <span>
                {a.city}, {a.state} {a.pincode}
              </span>
            </p>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
