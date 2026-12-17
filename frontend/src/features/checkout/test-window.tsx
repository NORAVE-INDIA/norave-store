"use client";

import { BOTTOM_SHEET, FIELD_LABEL, OUTLINE_BUTTON, SOLID_BUTTON } from "@/components/shared/solid-button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { formatPrice } from "@/lib/format/price";
import { ButtonIcon } from "@/components/shared/button-icon";

/**
 * The store's own test payment window, used while Mission Control has payments on the test checkout. No money moves:
 * the tester picks what happens, and the store decides the rest exactly as for a real payment.
 */
export function TestWindow({
  open,
  amountPaise,
  orderNumber,
  pending,
  onChoose,
  onClose,
}: {
  open: boolean;
  amountPaise: number;
  orderNumber: string;
  pending: boolean;
  onChoose: (outcome: "paid" | "failed") => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <SheetContent side="bottom" className={BOTTOM_SHEET}>
        <div className="flex flex-col gap-2">
          <p className={FIELD_LABEL}>Test payment</p>
          <SheetTitle className="font-luxe text-3xl font-light text-ink">Pay {formatPrice(amountPaise)}</SheetTitle>
          <SheetDescription className="text-sm text-pretty text-muted-foreground">
            Order {orderNumber}. This is a test, so no money moves. Choose what happens.
          </SheetDescription>
        </div>
        <div className="flex flex-col gap-3">
          <button type="button" disabled={pending} aria-busy={pending} onClick={() => onChoose("paid")} className={SOLID_BUTTON}>
            <ButtonIcon label={pending ? "Paying" : "Pay"} />
            {pending ? "Paying" : "Pay"}
          </button>
          <button type="button" disabled={pending} onClick={() => onChoose("failed")} className={OUTLINE_BUTTON}>
            <ButtonIcon label="Fail the payment" />
            Fail the payment
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
