"use client";

import { Dialog } from "@base-ui/react/dialog";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { PART_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { ThermalPrinter } from "@/components/shared/thermal-printer";
import { Skeleton } from "@/components/ui/skeleton";
import { type OrderPage, pieceNumber } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";
import { duration, ease, spring } from "@/lib/motion";

import { receiptFiles } from "./receipt-image";
import { ButtonIcon } from "@/components/shared/button-icon";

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

type Choice = "ask" | "print" | "later";

/** Seconds from Print my receipt to the first line: the arrival spring (about half a second) and a short warm up. */
const WARM_UP = 0.85;

/**
 * Order confirmed's receipt: first a quiet question, never a printer the shopper did not ask for. Yes brings the
 * printer, which prints at once; Not now leaves one line with a way to print it later. Focus follows the choice.
 */
export function OrderReceipt({ order, brand, tagline }: { order: OrderPage; brand: string; tagline: string }) {
  const [choice, setChoice] = useState<Choice>("ask");
  const still = useReducedMotion() ?? false;
  // Focus moves to the new panel when it arrives (the old one is still fading out when the choice is made).
  const chosen = useRef(false);
  const arrive = (el: HTMLDivElement | null) => {
    if (el && chosen.current) el.focus({ preventScroll: true });
  };
  const choose = (c: Choice) => {
    chosen.current = true;
    setChoice(c);
  };
  const card = "flex flex-col gap-3 border-t border-border pt-6 v2:rounded-card v2:border-t-0 v2:bg-card v2:p-6 v2:md:p-8";
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={choice}
          ref={arrive}
          tabIndex={-1}
          // The printer arrives like a thing set down: it rises, grows and comes into focus on a soft spring.
          initial={still ? { opacity: 0 } : choice === "print" ? { opacity: 0, y: 48, scale: 0.92, filter: "blur(8px)" } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, transition: { duration: duration.fast } }}
          transition={choice === "print" && !still ? spring : { duration: duration.base, ease }}
          className="origin-bottom outline-none"
        >
          {choice === "print" ? (
            <ReceiptPrinter order={order} brand={brand} tagline={tagline} startDelay={still ? 0 : WARM_UP} />
          ) : choice === "ask" ? (
            <div className={card}>
              <p className={PART_LABEL}>Your receipt</p>
              <h2 className="font-luxe text-2xl text-balance text-ink">May we print your receipt?</h2>
              <p className="text-sm text-pretty text-muted-foreground">A printed copy of this order, yours to keep or download.</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
                <button type="button" onClick={() => choose("print")} className={`${SOLID_BUTTON} sm:w-auto`}>
                  <ButtonIcon label="Print my receipt" />
                  Print my receipt
                </button>
                <button type="button" onClick={() => choose("later")} className={TEXT_BUTTON}>
                  <ButtonIcon label="Not now, thank you" />
                  Not now, thank you
                </button>
              </div>
            </div>
          ) : (
            <div className={card}>
              <p className="text-sm text-pretty text-muted-foreground">Of course. Your receipt waits here whenever you would like it.</p>
              <button type="button" onClick={() => choose("print")} className={`${TEXT_BUTTON} self-start`}>
                <ButtonIcon label="Print it now" />
                Print it now
              </button>
            </div>
          )}
        </m.div>
      </AnimatePresence>
    </LazyMotion>
  );
}

/** The receipt printed line by line. TEAR opens the receipt to keep, with a download. */
function ReceiptPrinter({ order, brand, tagline, startDelay }: { order: OrderPage; brand: string; tagline: string; startDelay: number }) {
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
      <ThermalPrinter lines={lines} model={brand} caption="ORDER RECEIPT" tearHint="Keep a copy" startDelay={startDelay} width={440} reprint ariaLabel={`Receipt for order ${order.number}`} onTear={torn} />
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
                <ButtonIcon label="Download receipt" />
                Download receipt
              </button>
              <Dialog.Close className={TEXT_BUTTON}><ButtonIcon label="Close" />Close</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
