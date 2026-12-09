"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useRef, useState } from "react";

import { SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { ThermalPrinter } from "@/components/shared/thermal-printer";
import { Skeleton } from "@/components/ui/skeleton";
import { type OrderPage, pieceNumber } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";

import { receiptFiles } from "./receipt-image";

const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

/** The time an order was placed, 12 hour with uppercase AM/PM, in IST. */
function timeOf(iso: string): string {
  return clock.format(new Date(iso)).replace(/\s*(am|pm)$/i, (m) => ` ${m.trim().toUpperCase()}`);
}

/** The order as receipt lines for the printer (markup in thermal-printer.tsx). Every word comes from the order and
 * the brand set in Mission Control. */
export function receiptLines(o: OrderPage, brand: string, tagline: string): string[] {
  const lines = ["%", `# ${brand}`];
  if (tagline.trim()) lines.push(`@ ${tagline.trim()}`);
  lines.push("", "~ Order confirmed", "", `Order | ${o.number}`, `Placed | ${formatInstantDay(o.placed_at)}, ${timeOf(o.placed_at)}`);
  lines.push(`Pieces | ${o.pieces}`, "=", "@ What you chose", "");
  o.lines.forEach((l, i) => {
    if (i > 0) lines.push("");
    lines.push(`${l.name} | ${formatPrice(l.total_paise)}`);
    const about = [l.size, l.colour].filter(Boolean).join(", ");
    lines.push(`  ${[about, l.quantity > 1 ? `${l.quantity} x ${formatPrice(l.price_paise)}` : ""].filter(Boolean).join(", ")}`);
    if (l.preorder && l.piece_numbers.length > 0) {
      const nums = l.piece_numbers.map(pieceNumber).join(", ");
      lines.push(`  ${l.piece_numbers.length > 1 ? "Pieces" : "Piece"} ${nums}${l.batch_number ? ` of Batch ${pieceNumber(l.batch_number)}` : ""}`);
    }
    if (l.promise) lines.push(`  ${l.promise}`);
  });
  lines.push("", "-", `Subtotal | ${formatPrice(o.subtotal_paise)}`);
  if (o.discount_paise > 0) lines.push(`${o.code ? `Code ${o.code}` : "Saving"} | \u2212${formatPrice(o.discount_paise)}`);
  lines.push(`Delivery | ${o.delivery_paise === 0 ? "Complimentary" : formatPrice(o.delivery_paise)}`);
  lines.push(`* Total | ${formatPrice(o.total_paise)}`, "=");
  if (o.address) {
    const a = o.address;
    lines.push("@ Delivering to", "", `^${a.name}`, `^${a.line1}`);
    if (a.line2) lines.push(`^${a.line2}`);
    lines.push(`^${a.city}, ${a.state} ${a.pincode}`, "-");
  }
  lines.push("", "^We email you when it leaves us,", "^with its tracking number.", "", "~ Thank you", "", "%", `# ${brand}`, "");
  return lines;
}

/** Order confirmed's receipt, printed line by line. TEAR opens the receipt to keep, with a download. */
export function OrderReceipt({ order, brand, tagline }: { order: OrderPage; brand: string; tagline: string }) {
  const lines = receiptLines(order, brand, tagline);
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<{ url: string; pdf: string } | null>(null);
  const [failed, setFailed] = useState(false);
  // TEAR opens the popup once the paper has fallen; a second tap while it waits is ignored, and leaving clears it.
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const torn = () => {
    if (timer.current || open) return;
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      setOpen(true);
    }, 700);
  };

  // Draw the image when the popup opens; free it when it closes or the page goes away.
  useEffect(() => {
    if (!open) return;
    let urls: string[] = [];
    let gone = false;
    receiptFiles(lines)
      .then(({ jpeg, pdf }) => {
        if (gone) return;
        urls = [URL.createObjectURL(jpeg), URL.createObjectURL(pdf)];
        setImage({ url: urls[0], pdf: urls[1] });
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
      setImage(null);
      setFailed(false);
    };
    // lines is rebuilt each render from the same order, so the order number stands for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order.number]);

  const download = () => {
    if (!image) return;
    const a = document.createElement("a");
    a.href = image.pdf;
    // NORAVÉ becomes NORAVE in the file name: accents and other characters a file name may not hold are dropped.
    const safe = brand.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
    a.download = `${safe || "receipt"}-receipt-${order.number}.pdf`;
    a.click();
  };

  return (
    <>
      <ThermalPrinter lines={lines} model={brand} caption="ORDER RECEIPT" width={440} reprint ariaLabel={`Receipt for order ${order.number}`} onTear={torn} />
      <p className="mt-2 text-center text-xs text-pretty text-muted-foreground">Press Tear to keep a copy of your receipt.</p>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-overlay transition-opacity duration-(--duration-base) data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-5 border border-border bg-background p-6 transition duration-(--duration-base) ease-(--ease-soft) v2:rounded-card v2:border-0 v2:bg-card v2:shadow-lift data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-starting-style:opacity-0">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="font-luxe text-2xl text-ink">Your receipt</Dialog.Title>
              <Dialog.Description className="text-sm text-pretty text-muted-foreground">Order {order.number}, to keep or print.</Dialog.Description>
            </div>
            <div className="min-h-40 overflow-y-auto border border-border bg-surface v2:rounded-inner">
              {image ? (
                // A blob made on this page, so next/image has nothing to optimise.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image.url} alt={`Receipt for order ${order.number}`} className="block h-auto w-full" />
              ) : failed ? (
                <p className="p-6 text-sm text-muted-foreground">The receipt could not be drawn just now. Your order page keeps every detail.</p>
              ) : (
                <Skeleton className="h-96 w-full rounded-none v2:rounded-inner" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <button type="button" className={SOLID_BUTTON} onClick={download} disabled={!image}>
                Download receipt
              </button>
              <Dialog.Close className={TEXT_BUTTON}>Close</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
