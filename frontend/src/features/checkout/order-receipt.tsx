"use client";

import { ThermalPrinter } from "@/components/shared/thermal-printer";
import type { OrderPage } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";

/** The order as receipt lines for the printer: every word comes from the order and the brand name. */
export function receiptLines(o: OrderPage, brand: string): string[] {
  const lines = [`# ${brand.toUpperCase()}`, "^Order confirmed", "=", `Order | ${o.number}`, `Date | ${formatInstantDay(o.placed_at)}`, "-"];
  for (const l of o.lines) {
    lines.push(`${l.name} | ${formatPrice(l.total_paise)}`);
    const about = [l.size, l.colour, l.quantity > 1 ? `${l.quantity} pieces` : ""].filter(Boolean).join(", ");
    if (about) lines.push(`  ${about}`);
  }
  lines.push("-", `Delivery | ${o.delivery_paise === 0 ? "Free" : formatPrice(o.delivery_paise)}`, `* TOTAL | ${formatPrice(o.total_paise)}`, "=", "^Thank you");
  return lines;
}

/** Order confirmed's receipt, printed line by line. FEED and TEAR work; TEAR prints it again. */
export function OrderReceipt({ order, brand }: { order: OrderPage; brand: string }) {
  return <ThermalPrinter lines={receiptLines(order, brand)} model={brand.toUpperCase()} caption="ORDER RECEIPT" width={420} ariaLabel={`Receipt for order ${order.number}`} />;
}
