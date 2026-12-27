"use client";

import { useState } from "react";

import { BatchEmailsBox } from "@/components/shared/batch-emails-box";

import { goSignInAgain, sendAccount } from "./send";

type Channel = "batch_emails" | "offers_emails" | "review_emails";
/** Where a choice is made: the account, the welcome, or Order confirmed. Kept with the shopper's yes or no. */
type Place = "account" | "welcome" | "order";

const BOXES: Record<Channel, { label: string; hint: string }> = {
  batch_emails: { label: "Email me when a new batch opens", hint: "Only about new batches, never anything else." },
  offers_emails: { label: "Email me about offers", hint: "Now and then, when there is an offer worth knowing or a piece you saved costs less." },
  review_emails: { label: "Ask me to review what I bought", hint: "One email some days after an order is delivered, asking how it fits and feels." },
};

/** The words beside a box, the same everywhere it is asked. `words` goes with every change and is kept with it. */
export function messageWords(channel: Channel, place: Place) {
  const { label, hint: about } = BOXES[channel];
  const hint = `${about} You can turn it off ${place === "account" ? "here" : "in your account"} at any time.`;
  return { label, hint, words: `${label}. ${hint}` };
}

/**
 * One message choice, saved on the tap. The box waits while its save is on the way, and turns back with the reason if
 * it fails. `here` is the page to come back to when the session has ended.
 */
export function MessageChoice({ channel, start, place, here }: { channel: Channel; start: boolean; place: Place; here: string }) {
  const [on, setOn] = useState(start);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const { label, hint, words } = messageWords(channel, place);

  const change = async (next: boolean) => {
    setOn(next);
    setBusy(true);
    setStatus("");
    setError("");
    const res = await sendAccount("PATCH", "/api/account", { [channel]: next, place, words });
    setBusy(false);
    if (res.ok) return setStatus("Saved.");
    if (res.code === "SIGNED_OUT") return goSignInAgain(here);
    // Back to what it was before this tap (a box only takes one tap at a time, so that is the other value).
    setOn(!next);
    setError(res.message);
  };

  return (
    <div className="flex flex-col gap-2">
      <BatchEmailsBox name={channel} checked={on} disabled={busy} onChange={(next) => void change(next)} label={label} hint={hint} />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {/* The switch moving is the answer on screen; a screen reader still hears it was kept. */}
      <p role="status" className="sr-only">
        {status}
      </p>
    </div>
  );
}

/**
 * Message choices (Phase 6, step 6a; review requests 8d): order updates are always on; new batches, offers and review
 * requests are the shopper's own.
 */
export function MessageChoices({ batchEmails, offersEmails, reviewEmails }: { batchEmails: boolean; offersEmails: boolean; reviewEmails: boolean }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-base text-foreground">Order updates are always on</p>
        <p className="text-sm text-pretty text-muted-foreground">
          When an order is confirmed, on its way, delivered or refunded. They are part of every order, so they cannot be turned off.
        </p>
      </div>
      <MessageChoice channel="batch_emails" start={batchEmails} place="account" here="/account" />
      <MessageChoice channel="offers_emails" start={offersEmails} place="account" here="/account" />
      <MessageChoice channel="review_emails" start={reviewEmails} place="account" here="/account" />
    </div>
  );
}
