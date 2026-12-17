"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { BOTTOM_SHEET, FIELD_LABEL, NOTE, OUTLINE_BUTTON, PART_LABEL, SOLID_BUTTON, TEXT_BOX } from "@/components/shared/solid-button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { MAX_TICKET_WORDS, type OrderPage, TICKET_TOPIC_WORDS, TICKET_TOPICS, type TicketTopic, orderPageSchema } from "@/lib/api/checkout";
import { formatInstant, formatInstantDay } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { ButtonIcon } from "@/components/shared/button-icon";

type Ticket = OrderPage["tickets"][number];

const TRY_AGAIN = "That did not go through. Please try again in a moment.";

/** How a ticket stands, in the shopper's words. */
export function ticketState(t: Pick<Ticket, "state">): string {
  return { open: "Waiting for our reply", answered: "We replied", closed: "Closed" }[t.state];
}

/** Sends a new ticket or an answer on one; answers the order as it is now, or the plain words of a refusal. */
async function send(number: string, payload: { topic?: TicketTopic; ticket?: string; body: string }): Promise<{ order?: OrderPage; problem: string }> {
  try {
    const res = await fetch(`/api/orders/${number}/help`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      credentials: "same-origin",
    });
    const json = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) return { problem: (json as { error?: { message?: string } } | null)?.error?.message || TRY_AGAIN };
    const order = orderPageSchema.safeParse(json);
    return order.success ? { order: order.data, problem: "" } : { problem: "" };
  } catch {
    return { problem: TRY_AGAIN };
  }
}

/** A message box with its letter count, the same in the sheet and under a ticket. */
function Words({ id, value, onChange, disabled, label, rows = 4 }: { id: string; value: string; onChange: (v: string) => void; disabled: boolean; label: string; rows?: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={MAX_TICKET_WORDS}
        rows={rows}
        disabled={disabled}
        aria-describedby={`${id}-count`}
        className={cn(TEXT_BOX, "resize-y")}
      />
      <p id={`${id}-count`} className="self-end text-xs text-muted-foreground tabular-nums">
        {value.length} of {MAX_TICKET_WORDS}
      </p>
    </div>
  );
}

/** One ticket: its number and what happened, how it stands, the conversation, and an answer box while it is open. */
function TicketBlock({ number, ticket: t }: { number: string; ticket: Ticket }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const id = useId();
  const answer = async () => {
    setBusy(true);
    setProblem("");
    const out = await send(number, { ticket: t.number, body });
    setBusy(false);
    if (out.problem) {
      setProblem(out.problem);
      return;
    }
    setBody("");
    router.refresh();
  };
  return (
    <article className="flex flex-col gap-4 border border-border p-4 sm:p-5 v2:rounded-inner">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-foreground">
          <span className="tabular-nums">{t.number}</span> · {TICKET_TOPIC_WORDS[t.topic as TicketTopic] ?? t.topic}
        </p>
        <p className={FIELD_LABEL}>{ticketState(t)}</p>
      </header>
      <ol className="flex list-none flex-col gap-4" aria-label={`Messages on ${t.number}`}>
        {t.messages.map((m, i) => (
          <li key={`${m.at}-${i}`} className={cn("flex flex-col gap-1", m.author === "team" && "border-l-2 border-foreground pl-3 v2:rounded-inner v2:border-l-0 v2:bg-card v2:px-4 v2:py-3")}>
            <p className="text-xs text-muted-foreground">
              {m.author === "team" ? "Our reply" : "You"}, {formatInstant(m.at)}
            </p>
            <p className="text-sm whitespace-pre-line text-pretty text-foreground">{m.body}</p>
          </li>
        ))}
      </ol>
      {t.state === "closed" ? (
        <p className="text-sm text-muted-foreground">
          Closed{t.closed_at ? ` on ${formatInstantDay(t.closed_at)}` : ""}
          {t.outcome ? `: ${t.outcome}` : "."}
        </p>
      ) : (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <Words id={id} value={body} onChange={setBody} disabled={busy} label="Add to this" rows={3} />
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
          <button type="button" onClick={answer} disabled={busy || body.trim() === ""} className={cn(OUTLINE_BUTTON, "sm:w-auto sm:self-start")}>
            <ButtonIcon label={busy ? "Sending" : "Send"} />
            {busy ? "Sending" : "Send"}
          </button>
        </div>
      )}
    </article>
  );
}

/**
 * Help with this order (S10a1-3): the order's tickets with their conversations, and Ask for help, which opens a sheet
 * to say what happened. The ticket number shows at once and comes by email, with our promise to reply within 48
 * hours. helpEmail, from Mission Control, is shown as the other way to reach us.
 */
export function OrderHelp({ order, helpEmail }: { order: OrderPage; helpEmail: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState<TicketTopic | "">("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState("");
  const group = useId();
  const wordsId = useId();

  const submit = async () => {
    if (!topic) return;
    setBusy(true);
    setProblem("");
    const out = await send(order.number, { topic, body });
    setBusy(false);
    if (out.problem) {
      setProblem(out.problem);
      return;
    }
    const number = out.order?.tickets[0]?.number ?? "";
    setSent(number ? `Ticket ${number} is with us. We reply within 48 hours, by email and here.` : "Your message is with us. We reply within 48 hours.");
    setOpen(false);
    setTopic("");
    setBody("");
    router.refresh();
  };

  return (
    <div id="help" className="flex scroll-mt-28 flex-col gap-4 border-t border-border pt-6">
      <p className={PART_LABEL}>Help with this order</p>
      <p role="status" aria-live="polite" className={sent ? `${NOTE} text-base text-foreground` : "sr-only"}>
        {sent}
      </p>
      {order.tickets.map((t) => (
        <TicketBlock key={t.number} number={order.number} ticket={t} />
      ))}
      <button type="button" onClick={() => setOpen(true)} className={cn(OUTLINE_BUTTON, "sm:w-auto sm:self-start")}>
        <ButtonIcon label={order.tickets.length > 0 ? "Ask about something else" : "Ask for help"} />
        {order.tickets.length > 0 ? "Ask about something else" : "Ask for help"}
      </button>
      {helpEmail ? (
        <p className="text-sm text-muted-foreground">
          You can also write to us at{" "}
          <a href={`mailto:${helpEmail}?subject=${encodeURIComponent(`Order ${order.number}`)}`} className="text-foreground underline decoration-current/40 underline-offset-4">
            {helpEmail}
          </a>
          .
        </p>
      ) : null}
      <Sheet open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <SheetContent side="bottom" className={cn(BOTTOM_SHEET, "max-h-[92dvh] overflow-y-auto")}>
          <div className="flex flex-col gap-2">
            <SheetTitle className="font-luxe text-3xl font-light text-ink">Help with this order</SheetTitle>
            <SheetDescription className="text-sm text-pretty text-muted-foreground">
              Tell us what happened with {order.number}. You get a ticket number at once, and we reply within 48 hours, by email and on this page.
            </SheetDescription>
          </div>
          <fieldset className="flex flex-col gap-1" disabled={busy}>
            <legend className={cn(FIELD_LABEL, "mb-2")}>What happened?</legend>
            {TICKET_TOPICS.map((t) => (
              <label key={t} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
                <input type="radio" name={group} value={t} checked={topic === t} onChange={() => setTopic(t)} className="size-4 accent-foreground" />
                {TICKET_TOPIC_WORDS[t]}
              </label>
            ))}
          </fieldset>
          {order.can_return && (topic === "damaged" || topic === "size") ? (
            // Inside the 7 days a damaged piece or a size goes through Return or exchange, which books the pickup and holds the size.
            <p className={cn(NOTE, "text-sm text-pretty text-foreground")}>
              For this, choose{" "}
              <a href="#return" onClick={() => setOpen(false)} className="underline decoration-current/40 underline-offset-4">
                Return or exchange
              </a>{" "}
              on this page: we arrange the pickup, and a new size is held for you at once.
            </p>
          ) : null}
          <Words id={wordsId} value={body} onChange={setBody} disabled={busy} label="Your message" />
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
          <button type="button" onClick={submit} disabled={busy || !topic || body.trim() === ""} className={SOLID_BUTTON}>
            <ButtonIcon label={busy ? "Sending" : "Send"} />
            {busy ? "Sending" : "Send"}
          </button>
        </SheetContent>
      </Sheet>
    </div>
  );
}
