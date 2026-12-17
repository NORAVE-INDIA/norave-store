"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { FIELD_LABEL, NOTE, OUTLINE_BUTTON, PART_LABEL, TEXT_BUTTON } from "@/components/shared/solid-button";
import { type OrderPage, RETURN_REASON_WORDS, type ReturnState } from "@/lib/api/checkout";
import { formatInstantDay, formatShortDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

import { lastDay, ReturnSheet } from "./return-sheet";
import { ButtonIcon } from "@/components/shared/button-icon";

type Request = OrderPage["returns"][number];

/** Where a request stands, in the shopper's words. */
export const RETURN_STATE_WORDS: Record<ReturnState, string> = {
  asked: "Waiting for our reply",
  approved: "Approved, we arrange the pickup",
  refused: "Not accepted",
  pickup_booked: "Pickup booked",
  on_its_way: "On its way back to us",
  arrived: "With us",
  refunded: "Refunded",
  exchanged: "New size sent",
  settled: "Settled",
  called_off: "Called off",
};

/** The booked pickup in words (5b3): who comes and when, the tracking number while it travels, and that it reached us
 * (5b4); "" before. */
export function pickupWords(r: Pick<Request, "state" | "pickup_courier" | "pickup_tracking" | "pickup_on">): string {
  if (r.state === "arrived") return "It reached us. We are checking it.";
  if (!r.pickup_tracking) return "";
  const courier = r.pickup_courier || "The courier";
  if (r.state === "pickup_booked") {
    const when = r.pickup_on ? `on ${formatShortDay(r.pickup_on)}` : "in the next few days";
    return `${courier} collects it ${when}. Tracking number ${r.pickup_tracking}. Please keep the piece ready in its box, with its tags.`;
  }
  return r.state === "on_its_way" ? `With ${courier}, tracking number ${r.pickup_tracking}.` : "";
}

/** One piece of a request in words: what it was asked for and, once settled (5b5), what became of it. */
export function pieceWords(l: Request["lines"][number]): string {
  if (l.outcome === "refund") return `${formatPrice(l.refund_paise)} back to you`;
  if (l.outcome === "new_size") return `Size ${l.new_size} on its way`;
  if (l.outcome === "send_back") return "Sent back to you";
  if (l.reason === "size" && l.new_size) return `Size ${l.size} for ${l.new_size}`;
  return `${l.size ? `Size ${l.size}, ` : ""}${RETURN_REASON_WORDS[l.reason].toLowerCase()}`;
}

/** The settled request's money in words (5b5): where its refund is, "" when nothing was refunded. */
export function refundWords(r: Pick<Request, "lines" | "refund">): string {
  const paise = r.lines.reduce((sum, l) => sum + (l.outcome === "refund" ? l.refund_paise : 0), 0);
  if (paise <= 0) return "";
  if (r.refund === "processed") return `${formatPrice(paise)} has been sent back to the way you paid. Banks usually show it within 5 to 7 working days.`;
  return `${formatPrice(paise)} is on its way back to the way you paid. We email you when it is sent.`;
}

/** The pieces sent back to the shopper (5b5), by name, with the team's reason; "" when none was. */
export function sendBackWords(r: Pick<Request, "lines" | "send_back_reason">): string {
  const names = [...new Set(r.lines.filter((l) => l.outcome === "send_back").map((l) => l.name))];
  if (names.length === 0) return "";
  const why = r.send_back_reason.trim();
  return `We are sending the ${names.join(" and the ")} back to you, at our cost.${why ? ` ${why}` : ""}`;
}

/** One request: its number and step, the pieces and why, the team's reason when refused, and Call off while it waits. */
function RequestBlock({ number, request: r }: { number: string; request: Request }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const callOff = async () => {
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch(`/api/orders/${number}/returns`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ call_off: r.number }),
        credentials: "same-origin",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        setProblem(json?.error?.message || "That did not go through. Please try again in a moment.");
        return;
      }
      setSure(false);
      router.refresh();
    } catch {
      setProblem("That did not go through. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  };
  const waiting = r.state === "asked" || r.state === "approved";
  return (
    <article className="flex flex-col gap-4 border border-border p-4 sm:p-5 v2:rounded-inner">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-foreground">
          <span className="tabular-nums">{r.number}</span> · asked {formatInstantDay(r.asked_at)}
        </p>
        <p className={FIELD_LABEL}>{RETURN_STATE_WORDS[r.state]}</p>
      </header>
      <ul className="flex list-none flex-col gap-1.5 text-sm text-foreground">
        {r.lines.map((l, i) => (
          <li key={`${l.name}-${l.size}-${i}`}>
            <span className="font-luxe text-base text-ink">{l.name}</span>
            <span className="text-muted-foreground">
              {" "}
              · {pieceWords(l)}
            </span>
          </li>
        ))}
      </ul>
      {r.state === "refused" && r.refuse_reason ? <p className="text-sm text-pretty text-foreground">{r.refuse_reason}</p> : null}
      {r.state === "asked" ? <p className="text-sm text-muted-foreground">We reply within 48 hours, by email and here.</p> : null}
      {pickupWords(r) ? <p className="text-sm text-pretty text-foreground">{pickupWords(r)}</p> : null}
      {refundWords(r) ? <p className="text-sm text-pretty text-foreground">{refundWords(r)}</p> : null}
      {r.exchange_number ? (
        <p className="text-sm text-pretty text-foreground">
          {r.lines.some((l) => l.outcome === "new_size") ? "Your new size goes out on order" : "It comes back to you on order"}{" "}
          <Link href={`/orders/${r.exchange_number}`} className="tabular-nums underline underline-offset-4">
            {r.exchange_number}
          </Link>
          , with nothing to pay. We email you its tracking number.
        </p>
      ) : null}
      {sendBackWords(r) ? <p className="text-sm text-pretty text-foreground">{sendBackWords(r)}</p> : null}
      {waiting ? (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
          {sure ? (
            <div className="flex flex-col gap-3 sm:flex-row">
              <p className="text-sm text-pretty text-foreground sm:self-center">Call off this request? Any size held for you goes back on sale.</p>
              <button type="button" onClick={callOff} disabled={busy} className={cn(OUTLINE_BUTTON, "sm:w-auto")}>
                <ButtonIcon label={busy ? "Calling off" : "Yes, call it off"} />
                {busy ? "Calling off" : "Yes, call it off"}
              </button>
              <button type="button" onClick={() => setSure(false)} disabled={busy} className={cn(TEXT_BUTTON, "sm:self-center")}>
                <ButtonIcon label="Keep it" />
                Keep it
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setSure(true)} className={cn(TEXT_BUTTON, "self-start")}>
              <ButtonIcon label="Call off this request" />
              Call off this request
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}

/**
 * Return or exchange (5b1) on the owner's order page: the requests made and, while the 7 days after delivery last and
 * nothing is in progress, the button that opens the request sheet. Shown only on a delivered order or one with requests.
 */
export function OrderReturn({ order }: { order: OrderPage }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState("");
  if (order.returns.length === 0 && !order.return_until) return null;
  return (
    <div id="return" className="flex scroll-mt-28 flex-col gap-4 border-t border-border pt-6">
      <p className={PART_LABEL}>Return or exchange</p>
      <p role="status" aria-live="polite" className={sent ? `${NOTE} text-base text-foreground` : "sr-only"}>
        {sent}
      </p>
      {order.returns.map((r) => (
        <RequestBlock key={r.number} number={order.number} request={r} />
      ))}
      {order.can_return ? (
        <>
          <p className="text-sm text-pretty text-muted-foreground">
            A damaged or wrong piece comes back to us, and an unworn piece with its tags can change size once
            {order.return_until ? (
              <>
                , until <span className="whitespace-nowrap">{lastDay(order.return_until)}</span>
              </>
            ) : null}
            .
          </p>
          <button type="button" onClick={() => setOpen(true)} className={cn(OUTLINE_BUTTON, "sm:w-auto sm:self-start")}>
            <ButtonIcon label="Return or exchange" />
            Return or exchange
          </button>
          <ReturnSheet
            order={order}
            open={open}
            onOpenChange={setOpen}
            onSent={(o) => {
              const n = o?.returns[0]?.number ?? "";
              setSent(n ? `Request ${n} is with us.` : "Your request is with us.");
              setOpen(false);
              router.refresh();
            }}
          />
        </>
      ) : order.returns_closed && order.return_until && order.returns.every((r) => r.closed_at !== null) ? (
        <p className="text-sm text-pretty text-muted-foreground">
          Returns and exchanges for this order closed on <span className="whitespace-nowrap">{lastDay(order.return_until)}</span>. For anything
          else, choose Help with this order.
        </p>
      ) : null}
    </div>
  );
}
