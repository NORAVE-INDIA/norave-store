import Link from "next/link";

import { OUTLINE_BUTTON } from "@/components/shared/solid-button";
import { BuyAgain } from "@/features/orders/buy-again";
import { CancelOrder, KeepOrder } from "@/features/orders/cancel-order";
import { OrderHelp } from "@/features/orders/order-help";
import { OrderSteps, PiecePhoto } from "@/features/orders/order-steps";
import { stepTimes } from "@/features/orders/order-words";
import {
  type OrderPage,
  orderStep,
  orderState,
  pieceNumber,
} from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";

import { ParcelProgress } from "./parcel-progress";

/** What happens next, for the state the order is in. */
export function nextLine(o: OrderPage): string {
  if (o.refund === "processed" || o.status === "refunded")
    return "Your money has been sent back to the way you paid. Banks usually show it within 5 to 7 working days.";
  // An order that came back to us or was lost (13b-3d) is refunded, never cancelled.
  if (o.refund && o.status === "returned")
    return "Your money is on its way back to the way you paid. Banks usually show it within 5 to 7 working days.";
  if (o.refund)
    return "This order is cancelled and your money is on its way back to the way you paid. We email you when it is sent.";
  switch (o.status) {
    case "paid":
      return "We email you when your order leaves us, with its tracking number.";
    case "packed":
      return "Your order is packed. We email you when it leaves us, with its tracking number.";
    case "shipped":
      return o.shipped_at
        ? `Your order left us on ${formatInstantDay(o.shipped_at)} and is on its way to you.`
        : "Your order is on its way to you.";
    case "delivered":
      return o.delivered_at
        ? `Delivered on ${formatInstantDay(o.delivered_at)}. We hope you love it.`
        : "Your order was delivered. We hope you love it.";
    default:
      return "";
  }
}

/**
 * One order: its state and four steps, each line with its photo and promise (and its piece number for a pre-order),
 * the totals and, for its owner, the address, Buy again, help and, at the very foot, Cancel this order while it may
 * still be cancelled (S10a1-2). Track your order shows it without the address and without the owner's actions.
 * helpEmail is the house's contact email from Mission Control, for Help with this order.
 */
export function OrderView({
  order,
  helpEmail = "",
}: {
  order: OrderPage;
  helpEmail?: string;
}) {
  const requested =
    order.cancel_requested_at !== null && order.status === "paid";
  const next = requested ? "" : nextLine(order);
  const a = order.address;
  const owner = a !== undefined;
  const step = orderStep(order.status, order.refund);
  return (
    <div className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-16">
      <div className="flex flex-col gap-10">
        <div className="flex flex-col gap-2 border-t border-border pt-6">
          <p className="tracking-label text-xs uppercase text-muted-foreground">
            {orderState(order.status, order.refund, requested)}
          </p>
          {next ? (
            <p className="text-base text-pretty text-foreground">{next}</p>
          ) : null}
          {order.tracking_number ? (
            <p className="text-sm text-muted-foreground">
              Tracking number {order.tracking_number}
            </p>
          ) : null}
          {order.test ? (
            <p className="mt-2 self-start border border-foreground px-3 py-1 text-[0.7rem] tracking-label uppercase text-foreground">
              Test order
            </p>
          ) : null}
          {requested ? (
            <div
              role="status"
              className="mt-2 flex flex-col gap-4 border-l-2 border-foreground py-1 pl-4"
            >
              <p className="text-base text-pretty text-foreground">
                We have your request to cancel. We confirm it within a day, and
                your money goes back in full to the way you paid. Until then it
                does not leave us.
              </p>
              {owner ? <KeepOrder number={order.number} /> : null}
            </div>
          ) : null}
          {step >= 0 ? (
            <OrderSteps step={step} times={stepTimes(order)} className="mt-6" />
          ) : null}
        </div>
        {order.parcel &&
        (order.status === "shipped" || order.status === "delivered") ? (
          <ParcelProgress
            parcel={order.parcel}
            delivered={order.status === "delivered"}
          />
        ) : null}
        <ul className="flex list-none flex-col divide-y divide-border border-t border-border">
          {order.lines.map((l, i) => (
            <li
              key={`${l.name}-${l.size}-${i}`}
              className="flex items-start gap-4 py-5"
            >
              {l.slug ? (
                <Link
                  href={`/products/${l.slug}`}
                  tabIndex={-1}
                  aria-hidden
                  className="w-20 shrink-0"
                >
                  <PiecePhoto
                    image={l.image}
                    name={l.name}
                    sizes="80px"
                    faded={step < 0}
                  />
                </Link>
              ) : (
                <PiecePhoto
                  image={l.image}
                  name={l.name}
                  sizes="80px"
                  faded={step < 0}
                  className="w-20"
                />
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="flex items-baseline justify-between gap-4 text-base text-foreground">
                  <span className="min-w-0 font-luxe text-lg text-ink">
                    {l.name}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatPrice(l.total_paise)}
                  </span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {[
                    l.size,
                    l.colour,
                    l.quantity > 1 ? `${l.quantity} pieces` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {l.preorder && l.piece_numbers.length > 0 ? (
                  <p className="text-sm text-foreground">
                    {l.piece_numbers.length === 1 ? "Piece" : "Pieces"}{" "}
                    {l.piece_numbers.map(pieceNumber).join(", ")}
                    {l.batch_number
                      ? ` of Batch ${pieceNumber(l.batch_number)}`
                      : ""}
                  </p>
                ) : null}
                {l.promise ? (
                  <p className="text-sm text-muted-foreground">{l.promise}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {owner ? (
          <div
            id="buy-again"
            className="flex scroll-mt-28 flex-col gap-3 border-t border-border pt-6"
          >
            <p className="tracking-label text-xs uppercase text-muted-foreground">
              Buy again
            </p>
            <BuyAgain lines={order.lines} />
          </div>
        ) : null}
        {owner ? <OrderHelp order={order} helpEmail={helpEmail} /> : null}
        {owner && order.can_cancel ? (
          <div className="border-t border-border pt-6">
            <CancelOrder number={order.number} totalPaise={order.total_paise} />
          </div>
        ) : null}
      </div>
      <aside className="flex flex-col gap-8 md:sticky md:top-28 md:self-start">
        <div className="flex flex-col gap-2 border-t border-border pt-6 text-sm">
          <p className="flex justify-between text-muted-foreground">
            <span>Placed</span>
            <span>{formatInstantDay(order.placed_at)}</span>
          </p>
          <p className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span className="tabular-nums">
              {formatPrice(order.subtotal_paise)}
            </span>
          </p>
          <p className="flex justify-between text-muted-foreground">
            <span>Delivery</span>
            <span>
              {order.delivery_paise > 0
                ? formatPrice(order.delivery_paise)
                : "Free"}
            </span>
          </p>
          <p className="flex justify-between text-base text-foreground">
            <span>Paid</span>
            <span className="tabular-nums">
              {formatPrice(order.total_paise)}
            </span>
          </p>
        </div>
        {order.invoice_number ? (
          <div className="flex flex-col gap-3 border-t border-border pt-6">
            <p className="tracking-label text-xs uppercase text-muted-foreground">
              Tax invoice
            </p>
            <p className="text-sm text-muted-foreground">
              Invoice{" "}
              <span className="text-foreground tabular-nums">
                {order.invoice_number}
              </span>
              , with the GST you paid.
            </p>
            {/* A file to save, so a plain link and not a page change. */}
            <a
              href={`/orders/${order.number}/invoice`}
              download
              className={OUTLINE_BUTTON}
            >
              Download invoice
            </a>
          </div>
        ) : null}
        {a ? (
          <div className="flex flex-col gap-2 border-t border-border pt-6">
            <p className="tracking-label text-xs uppercase text-muted-foreground">
              Delivering to
            </p>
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
