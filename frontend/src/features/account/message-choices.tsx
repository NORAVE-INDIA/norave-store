"use client";

import { useState } from "react";

import { BatchEmailsBox } from "@/components/shared/batch-emails-box";

import { goSignInAgain, sendAccount } from "./send";

type Channel = "batch_emails" | "offers_emails" | "review_emails";

/** The words beside each box. They are sent with every change and kept with the shopper's yes or no. */
const BOXES: { channel: Channel; label: string; hint: string }[] = [
  {
    channel: "batch_emails",
    label: "Email me when a new batch opens",
    hint: "Only about new batches, never anything else. You can turn it off here at any time.",
  },
  {
    channel: "offers_emails",
    label: "Email me about offers",
    hint: "Now and then, when there is an offer worth knowing. You can turn it off here at any time.",
  },
  {
    channel: "review_emails",
    label: "Ask me to review what I bought",
    hint: "One email some days after an order is delivered, asking how it fits and feels. You can turn it off here at any time.",
  },
];

/**
 * Message choices (Phase 6, step 6a; review requests 8d): order updates are always on; new batches, offers and review
 * requests are the shopper's own,
 * each saved on the tap. A box waits while its save is on the way, and turns back with the reason if it fails.
 */
export function MessageChoices({
  batchEmails,
  offersEmails,
  reviewEmails,
}: {
  batchEmails: boolean;
  offersEmails: boolean;
  reviewEmails: boolean;
}) {
  const [on, setOn] = useState<Record<Channel, boolean>>({ batch_emails: batchEmails, offers_emails: offersEmails, review_emails: reviewEmails });
  // Each box waits for its own save, so tapping the other box meanwhile never frees or undoes this one.
  const [busy, setBusy] = useState<Record<Channel, boolean>>({ batch_emails: false, offers_emails: false, review_emails: false });
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const change = async (channel: Channel, next: boolean, words: string) => {
    setOn((s) => ({ ...s, [channel]: next }));
    setBusy((b) => ({ ...b, [channel]: true }));
    setStatus("");
    setError("");
    const res = await sendAccount("PATCH", "/api/account", { [channel]: next, place: "account", words });
    setBusy((b) => ({ ...b, [channel]: false }));
    if (res.ok) return setStatus("Saved.");
    if (res.code === "SIGNED_OUT") return goSignInAgain("/account");
    // Back to what it was before this tap (a box only takes one tap at a time, so that is the other value).
    setOn((s) => ({ ...s, [channel]: !next }));
    setError(res.message);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-base text-foreground">Order updates are always on</p>
        <p className="text-sm text-pretty text-muted-foreground">
          When an order is confirmed, on its way, delivered or refunded. They are part of every order, so they cannot be turned off.
        </p>
      </div>
      {BOXES.map((b) => (
        <BatchEmailsBox
          key={b.channel}
          name={b.channel}
          checked={on[b.channel]}
          disabled={busy[b.channel]}
          onChange={(next) => void change(b.channel, next, `${b.label}. ${b.hint}`)}
          label={b.label}
          hint={b.hint}
        />
      ))}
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
