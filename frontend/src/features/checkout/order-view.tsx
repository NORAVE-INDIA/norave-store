import Link from "next/link";

import { LinePrice } from "@/components/shared/line-price";
import { NOTE, OUTLINE_BUTTON, PART_LABEL, V2_LABEL } from "@/components/shared/solid-button";
import { BuyAgain } from "@/features/orders/buy-again";
import { CancelOrder, KeepOrder, ORDER_STATE } from "@/features/orders/cancel-order";
import { LineReview } from "@/features/orders/line-review";
import { OrderHelp } from "@/features/orders/order-help";
import { OrderReturn } from "@/features/orders/order-return";
import { OrderSteps, PiecePhoto } from "@/features/orders/order-steps";
import { paidBy, stepTimes } from "@/features/orders/order-words";
import { type OrderPage, orderStep, orderState, pieceNumber } from "@/lib/api/checkout";
import { formatInstant, formatInstantDay } from "@/lib/format/date";
import { formatMinus, formatPrice } from "@/lib/format/price";

import { ParcelProgress } from "./parcel-progress";
import { ButtonIcon } from "@/components/shared/button-icon";

/** What happens next, for the state the order is in. */
export function nextLine(o: OrderPage): string {
  if (o.refund === "processed" || o.status === "refunded") return "Your money has been sent back to the way you paid. Banks usually show it within 5 to 7 working days.";
  // An order that came back to us or was lost (13b-3d) is refunded, never cancelled.
  if (o.refund && o.status === "returned") return "Your money is on its way back to the way you paid. Banks usually show it within 5 to 7 working days.";
  if (o.refund) return "This order is cancelled and your money is on its way back to the way you paid. We email you when it is sent.";
  switch (o.status) {
    case "paid":
      return "We email you when your order leaves us, with its tracking number.";
    case "packed":
      return "Your order is packed. We email you when it leaves us, with its tracking number.";
    case "shipped":
      return o.shipped_at ? `Your order left us on ${formatInstantDay(o.shipped_at)} and is on its way to you.` : "Your order is on its way to you.";
    case "delivered":
      return o.delivered_at ? `Delivered on ${formatInstantDay(o.delivered_at)}. We hope you love it.` : "Your order was delivered. We hope you love it.";
    default:
      return "";
  }
}

/** The calm note inside the status card: the card is already the note's colour, so the panel takes the page's instead. */
const ON_CARD_NOTE = NOTE.replace("v2:bg-card", "v2:bg-background");

/**
 * One order: its state and four steps, each line with its photo and promise (and its piece number for a pre-order),
 * the totals and, for its owner, the address, Buy again (once delivered), help and, at the very foot, Cancel this order while it may
 * still be cancelled (S10a1-2). Track your order shows it without the address and without the owner's actions.
 * helpEmail is the house's contact email from Mission Control, for Help with this order. v2 is the new store (19h): the
 * owner's Buy again and Get help right under the steps, and an order summary with the number, the time it was placed, how it
 * was paid and the day it was delivered.
 */
export function OrderView({ order, helpEmail = "", v2 = false, withStatus = true }: { order: OrderPage; helpEmail?: string; v2?: boolean; withStatus?: boolean }) {
  const a = order.address;
  const owner = a !== undefined;
  // A gift's tracking page may be passed on, so it says no prices; its buyer still sees them (U7).
  const prices = owner || !order.gift;
  const step = orderStep(order.status, order.refund);
  const payment = paidBy(order.payment_method);
  return (
    // New store on a phone: the main column melts into the grid so the summary sits right after the pieces, before help.
    <div className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-16 v2:max-md:gap-10">
      <div className="flex flex-col gap-10 v2:max-md:contents">
        {withStatus ? <OrderStatus order={order} v2={v2} /> : null}
        {order.parcel && (order.status === "shipped" || order.status === "delivered") ? (
          <ParcelProgress parcel={order.parcel} delivered={order.status === "delivered"} />
        ) : null}
        <ul className="flex list-none flex-col divide-y divide-border border-t border-border">
          {order.lines.map((l, i) => (
            <li key={`${l.name}-${l.size}-${i}`} className="flex items-start gap-4 py-5">
              {l.slug ? (
                <Link href={`/products/${l.slug}`} tabIndex={-1} aria-hidden className="w-20 shrink-0">
                  <PiecePhoto image={l.image} name={l.name} sizes="80px" faded={step < 0} />
                </Link>
              ) : (
                <PiecePhoto image={l.image} name={l.name} sizes="80px" faded={step < 0} className="w-20" />
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="flex items-baseline justify-between gap-4 text-base text-foreground">
                <span className="min-w-0 font-luxe text-lg text-ink">{l.name}</span>
                {prices ? <LinePrice total={l.total_paise} saving={l.discount_paise} /> : null}
              </p>
              <p className="text-sm text-muted-foreground">{[l.size, l.colour, l.quantity > 1 ? `${l.quantity} pieces` : ""].filter(Boolean).join(" · ")}</p>
              {l.preorder && l.piece_numbers.length > 0 ? (
                <p className="text-sm text-foreground">
                  {l.piece_numbers.length === 1 ? "Piece" : "Pieces"} {l.piece_numbers.map(pieceNumber).join(", ")}
                  {l.batch_number ? ` of Batch ${pieceNumber(l.batch_number)}` : ""}
                </p>
              ) : null}
              {l.promise ? <p className="text-sm text-muted-foreground">{l.promise}</p> : null}
              {owner && l.variant_id ? <LineReview number={order.number} line={l} /> : null}
              </div>
            </li>
          ))}
        </ul>
        {owner && !v2 && order.status === "delivered" ? (
          <div id="buy-again" className="flex scroll-mt-28 flex-col gap-3 border-t border-border pt-6">
            <p className={PART_LABEL}>Buy again</p>
            <BuyAgain lines={order.lines} />
          </div>
        ) : null}
        {owner ? (
          <div className="v2:max-md:order-2">
            <OrderReturn order={order} />
          </div>
        ) : null}
        {owner ? (
          <div className="v2:max-md:order-2">
            <OrderHelp order={order} helpEmail={helpEmail} />
          </div>
        ) : null}
        {owner && order.can_cancel ? (
          <div className="border-t border-border pt-6 v2:max-md:order-2">
            <CancelOrder number={order.number} totalPaise={order.total_paise} />
          </div>
        ) : null}
      </div>
      {/* One rounded card in the new store, its first part without the rule above it. */}
      <aside className="flex flex-col gap-8 md:sticky md:top-28 md:self-start v2:gap-6 v2:md:top-32 v2:rounded-card v2:bg-card v2:p-6 v2:max-md:order-1">
        <div className="flex flex-col gap-2 border-t border-border pt-6 text-sm v2:border-t-0 v2:pt-0">
          {v2 ? (
            <>
              <h2 className={`${PART_LABEL} mb-2`}>Order summary</h2>
              <p className="flex justify-between gap-4 text-muted-foreground">
                <span>Order</span>
                <span className="text-foreground tabular-nums">{order.number}</span>
              </p>
            </>
          ) : null}
          <p className="flex justify-between text-muted-foreground">
            <span>Placed</span>
            <span>{v2 ? formatInstant(order.placed_at) : formatInstantDay(order.placed_at)}</span>
          </p>
          {v2 && order.delivered_at && order.status === "delivered" ? (
            <p className="flex justify-between gap-4 text-muted-foreground">
              <span>Delivered</span>
              <span className="text-right">{formatInstant(order.delivered_at)}</span>
            </p>
          ) : null}
          {v2 && payment ? (
            <p className="flex justify-between gap-4 text-muted-foreground">
              <span>Paid by</span>
              <span>{payment}</span>
            </p>
          ) : null}
          {order.exchange_of ? (
            <p className="flex justify-between gap-4 text-muted-foreground">
              <span>Exchange for</span>
              {owner ? (
                <Link href={`/orders/${order.exchange_of}`} className="text-foreground tabular-nums underline underline-offset-4">
                  {order.exchange_of}
                </Link>
              ) : (
                <span className="text-foreground tabular-nums">{order.exchange_of}</span>
              )}
            </p>
          ) : null}
          {order.gift ? (
            <div className="flex flex-col gap-1.5 text-muted-foreground">
              <p className="flex justify-between gap-4">
                <span>Gift</span>
                <span className="text-right">No prices in the parcel</span>
              </p>
              {order.gift_note ? <p dir="auto" className="font-display text-base whitespace-pre-line text-pretty text-foreground italic">{order.gift_note}</p> : null}
            </div>
          ) : null}
          {prices ? (
            <>
          <p className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatPrice(order.subtotal_paise)}</span>
          </p>
          {order.discount_paise > 0 ? (
            <p className="flex justify-between text-muted-foreground">
              <span>{order.exchange_of ? "Covered by your return" : order.code ? `Code ${order.code}` : "Saving"}</span>
              <span className="tabular-nums">{formatMinus(order.discount_paise)}</span>
            </p>
          ) : null}
          <p className="flex justify-between text-muted-foreground">
            <span>Delivery</span>
            <span>{order.delivery_paise > 0 ? formatPrice(order.delivery_paise) : "Complimentary"}</span>
          </p>
          <p className="flex justify-between text-base text-foreground v2:mt-2 v2:border-t v2:border-border v2:pt-3">
            <span>{order.exchange_of ? "To pay" : v2 ? "Total paid" : "Paid"}</span>
            <span className="tabular-nums">{order.exchange_of ? "Nothing" : formatPrice(order.total_paise)}</span>
          </p>
            </>
          ) : null}
        </div>
        {order.invoice_number ? (
          <div className="flex flex-col gap-3 border-t border-border pt-6">
            <p className={PART_LABEL}>Tax invoice</p>
            <p className="text-sm text-muted-foreground">
              Invoice <span className="text-foreground tabular-nums">{order.invoice_number}</span>, with the GST you paid.
            </p>
            {/* A file to save, so a plain link and not a page change. */}
            <a href={`/orders/${order.number}/invoice`} download className={OUTLINE_BUTTON}>
              <ButtonIcon label="Download invoice" />
              Download invoice
            </a>
          </div>
        ) : null}
        {a ? (
          <div className="flex flex-col gap-2 border-t border-border pt-6">
            <p className={PART_LABEL}>Delivering to</p>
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

/**
 * Where the order is: its state, what happens next, the four steps and, for its owner in the new store, Buy again and
 * Get help. The order page shows it at the top of its main column; Order confirmed shows it beside the receipt (withStatus
 * on OrderView turns it off there, so it is never shown twice), without the buttons: a moment of thanks, not of trouble.
 */
export function OrderStatus({ order, v2 = false, actions = true }: { order: OrderPage; v2?: boolean; actions?: boolean }) {
  const requested = order.cancel_requested_at !== null && order.status === "paid";
  const next = requested ? "" : nextLine(order);
  const owner = order.address !== undefined;
  const step = orderStep(order.status, order.refund);
  return (
    <div id={ORDER_STATE} tabIndex={-1} className="flex flex-col gap-2 border-t border-border pt-6 outline-none v2:rounded-card v2:border-t-0 v2:bg-card v2:p-6 v2:md:p-8">
      <p className={PART_LABEL}>{orderState(order.status, order.refund, requested)}</p>
      {next ? <p className="text-base text-pretty text-foreground">{next}</p> : null}
      {order.tracking_number ? <p className="text-sm text-muted-foreground">Tracking number {order.tracking_number}</p> : null}
      {order.test ? <p className={`mt-2 self-start border border-foreground px-3 py-1 text-[0.7rem] tracking-label uppercase text-foreground v2:rounded-full v2:border-border-strong ${V2_LABEL}`}>Test order</p> : null}
      {requested ? (
        <div role="status" className={`mt-2 flex flex-col gap-4 ${ON_CARD_NOTE}`}>
          <p className="text-base text-pretty text-foreground">
            We have your request to cancel. We confirm it within a day, and your money goes back in full to the way you paid. Until then
            it does not leave us.
          </p>
          {owner ? <KeepOrder number={order.number} /> : null}
        </div>
      ) : null}
      {step >= 0 ? <OrderSteps step={step} times={stepTimes(order)} className="mt-6" /> : null}
      {v2 && owner && actions ? (
        // Buy again works right here once the order has arrived; help is further down the page, so a plain in page link.
        <div id="buy-again" className="mt-6 flex scroll-mt-28 flex-col gap-3 sm:flex-row sm:items-start">
          {order.status === "delivered" ? <BuyAgain lines={order.lines} /> : null}
          <a href="#help" className={`${OUTLINE_BUTTON} sm:w-auto`}>
            <ButtonIcon label="Get help with this order" />
            Get help with this order
          </a>
        </div>
      ) : null}
    </div>
  );
}
