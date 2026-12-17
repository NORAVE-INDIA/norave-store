"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

import { BOTTOM_SHEET, FIELD_LABEL, OUTLINE_BUTTON, SOLID_BUTTON, TEXT_BOX, TEXT_BUTTON } from "@/components/shared/solid-button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { CANCEL_REASON_WORDS, CANCEL_REASONS, type CancelReason, MAX_REASON_WORDS } from "@/lib/api/checkout";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";
import { ButtonIcon } from "@/components/shared/button-icon";

const TRY_AGAIN = "That did not go through. Please try again in a moment.";

/** The order page's status card: where the focus lands once cancel or keep goes through, as the button that was pressed is gone. */
export const ORDER_STATE = "order-state";
const focusState = () => document.getElementById(ORDER_STATE);

/** Sends Cancel or Keep for one of the shopper's own orders; the plain words of a refusal come back as the error. */
type Choice = CancelReason | "other" | "";

async function send(number: string, action: "cancel" | "keep", reason?: Choice, words?: string): Promise<string> {
  try {
    const res = await fetch(`/api/orders/${number}/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(action === "cancel" ? { reason: reason ?? "", words: reason === "other" ? (words ?? "") : "" } : {}),
      credentials: "same-origin",
    });
    if (res.ok) return "";
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message || TRY_AGAIN;
  } catch {
    return TRY_AGAIN;
  }
}

/**
 * Cancel this order (S10a1-2): a quiet line at the foot of the order page, never a button beside the pieces, that
 * opens a sheet asking to cancel. Keep my order is the main choice there; asking to cancel is the second. The team
 * or the store after a day settles the request, so the words promise a full refund, not an instant one.
 */
export function CancelOrder({ number, totalPaise }: { number: string; totalPaise: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Choice>("");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const group = useId();
  const wordsId = useId();
  const needsWords = reason === "other" && words.trim() === "";
  const sent = useRef(false);
  // Once sent, the card takes the focus itself: handed to the sheet, it would move on to the card's first button.
  const afterClose = () => {
    if (!sent.current) return true;
    sent.current = false;
    focusState()?.focus();
    return false;
  };

  const ask = async () => {
    setBusy(true);
    setError("");
    const problem = await send(number, "cancel", reason, words);
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    sent.current = true;
    setOpen(false);
    router.refresh();
  };

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Changed your mind before it leaves us?{" "}
        {/* In the sentence it is one line tall; the new store gives a finger the full 44 px around it, unseen. */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            TEXT_BUTTON,
            "min-h-0 align-baseline v2:relative v2:after:absolute v2:after:-inset-3 v2:after:content-['']",
          )}
        >
          <ButtonIcon label="Cancel this order" />
          Cancel this order
        </button>
      </p>
      <Sheet open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <SheetContent side="bottom" className={BOTTOM_SHEET} finalFocus={afterClose}>
          <div className="flex flex-col gap-2">
            <SheetTitle className="font-luxe text-3xl font-light text-ink">Cancel this order?</SheetTitle>
            <SheetDescription className="text-sm text-pretty text-muted-foreground">
              We confirm it within a day, and your {formatPrice(totalPaise)} goes back in full to the way you paid. Banks usually show it within 5 to 7
              working days.
            </SheetDescription>
          </div>
          <fieldset className="flex flex-col gap-1" disabled={busy}>
            <legend className={cn(FIELD_LABEL, "mb-2")}>Why are you cancelling? (optional)</legend>
            {([...CANCEL_REASONS, "other", ""] as Choice[]).map((r) => (
              <label key={r || "none"} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
                <input type="radio" name={group} value={r} checked={reason === r} onChange={() => setReason(r)} className="size-4 accent-foreground" />
                {r === "other" ? "Something else" : r ? CANCEL_REASON_WORDS[r] : "Rather not say"}
              </label>
            ))}
            {reason === "other" ? (
              <div className="mt-2 flex flex-col gap-1.5">
                <label htmlFor={wordsId} className="sr-only">
                  Your reason, in your own words
                </label>
                <textarea
                  id={wordsId}
                  value={words}
                  onChange={(e) => setWords(e.target.value)}
                  maxLength={MAX_REASON_WORDS}
                  rows={3}
                  autoFocus
                  placeholder="Tell us in your own words"
                  aria-describedby={`${wordsId}-count`}
                  className={cn(TEXT_BOX, "resize-none")}
                />
                <p id={`${wordsId}-count`} className="self-end text-xs text-muted-foreground tabular-nums">
                  {words.length} of {MAX_REASON_WORDS}
                </p>
              </div>
            ) : null}
          </fieldset>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-col gap-3">
            <button type="button" onClick={() => setOpen(false)} disabled={busy} className={SOLID_BUTTON}>
              <ButtonIcon label="Keep my order" />
              Keep my order
            </button>
            <button type="button" onClick={ask} disabled={busy || needsWords} className={OUTLINE_BUTTON}>
              <ButtonIcon label={busy ? "Asking" : "Ask to cancel"} />
              {busy ? "Asking" : "Ask to cancel"}
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Keep my order: withdraws the shopper's own request to cancel, so the order goes ahead. */
export function KeepOrder({ number }: { number: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const keep = async () => {
    setBusy(true);
    setError("");
    const problem = await send(number, "keep");
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    focusState()?.focus();
    router.refresh();
  };
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={keep} disabled={busy} className={cn(OUTLINE_BUTTON, "sm:w-auto")}>
        <ButtonIcon label={busy ? "Keeping it" : "Keep my order"} />
        {busy ? "Keeping it" : "Keep my order"}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
