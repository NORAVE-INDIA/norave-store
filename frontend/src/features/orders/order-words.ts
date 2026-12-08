import { type OrderLine, orderStep, orderState } from "@/lib/api/checkout";
import { formatInstantDay, formatWeekday } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";

/** The words Your orders and the order page say about an order (S10a1-2), in one place so both say the same. */

/** The order's big line on its journey panel: where it is, in the shopper's terms. */
export function journeyHeadline(o: OrderLine, now: number): string {
  if (o.cancel_requested_at && o.status === "paid") return "Cancellation requested";
  switch (o.status) {
    case "paid":
      return "Confirmed, we are preparing it";
    case "packed":
      return "Packed and ready to leave us";
    case "shipped":
      return o.expected_by ? `Arriving ${formatWeekday(o.expected_by)}` : "On its way to you";
    case "delivered":
      if (o.delivered_at && formatInstantDay(o.delivered_at) === formatInstantDay(new Date(now).toISOString())) return "Delivered today";
      return o.delivered_at ? `Delivered on ${formatInstantDay(o.delivered_at)}` : "Delivered";
    default:
      return orderState(o.status, o.refund);
  }
}

/** One plain sentence under an order's state on the ledger. */
export function ledgerLine(o: OrderLine): string {
  if (o.refund === "processed" || o.status === "refunded") {
    return `${formatPrice(o.total_paise)} went back to the way you paid.`;
  }
  if (o.refund && o.status === "returned") return `${formatPrice(o.total_paise)} is on its way back to the way you paid.`;
  if (o.refund) return `Cancelled. ${formatPrice(o.total_paise)} is on its way back to the way you paid.`;
  if (o.status === "cancelled") return o.cancelled_at ? `Cancelled on ${formatInstantDay(o.cancelled_at)}.` : "Cancelled.";
  if (o.cancel_requested_at && o.status === "paid") return "We have your request to cancel and confirm it within a day.";
  switch (o.status) {
    case "delivered":
      return o.delivered_at ? `Delivered on ${formatInstantDay(o.delivered_at)}.` : "Delivered.";
    case "shipped":
      return o.shipped_at ? `Left us on ${formatInstantDay(o.shipped_at)}.` : "On its way to you.";
    case "packed":
      return "Packed and ready to leave us.";
    case "paid":
      return "Confirmed. We email you when it leaves us.";
    default:
      return "";
  }
}

/** The time under each of the four steps, where it is known. Packing has no time of its own on the order. */
export function stepTimes(o: OrderLine): (string | null)[] {
  const step = orderStep(o.status, o.refund);
  const delivered = o.delivered_at ? formatInstantDay(o.delivered_at) : step < 3 && o.expected_by ? `By ${formatInstantDay(o.expected_by)}` : null;
  return [formatInstantDay(o.placed_at), null, o.shipped_at ? formatInstantDay(o.shipped_at) : null, delivered];
}

/** The pieces of an order in a few words: "Cognac Western Boot and 1 more". */
export function piecesText(o: OrderLine): string {
  const first = o.items[0]?.name;
  if (!first) return o.pieces === 1 ? "1 piece" : `${o.pieces} pieces`;
  const more = o.items.length - 1;
  return more > 0 ? `${first} and ${more} more` : first;
}

const PAID_BY: Record<string, string> = {
  upi: "UPI",
  card: "Card",
  netbanking: "Netbanking",
  wallet: "Wallet",
  emi: "EMI",
  paylater: "Pay later",
  test: "Test payment",
};

/** How an order was paid, in the shopper's words, or empty when the engine named a way we do not know. */
export function paidBy(method: string): string {
  return PAID_BY[method] ?? "";
}
