"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Stars } from "@/components/shared/stars";
import { FIELD_LABEL, OUTLINE_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import type { LineReview as Review, OrderPage, ReviewState } from "@/lib/api/checkout";
import { cn } from "@/lib/utils";

import { type ReviewPiece, ReviewSheet } from "./review-sheet";
import { ButtonIcon } from "@/components/shared/button-icon";

type Line = OrderPage["lines"][number];

/** Where a review stands, in the buyer's words. */
export const REVIEW_STATE_WORDS: Record<ReviewState, string> = {
  waiting: "Waiting to be read",
  shown: "Shown on the piece's page",
  hidden: "Not shown",
  returned: "Not shown",
};

/**
 * Reviews (Phase 8) on one piece of the owner's order: Write a review while the piece is kept, or the review written,
 * where it stands, why it is not shown, our reply once it shows, and Change or Remove. Nothing for a piece that was
 * not kept and has no review.
 */
export function LineReview({ number, line }: { number: string; line: Line }) {
  const router = useRouter();
  if (!line.review && !line.can_review) return null;
  return (
    <OwnReview
      review={line.review}
      canWrite={line.can_review}
      piece={{ name: line.name, size: line.size, slug: line.slug ?? "" }}
      endpoint={`/api/orders/${number}/reviews`}
      extra={{ variant_id: line.variant_id ?? "" }}
      onChanged={() => router.refresh()}
    />
  );
}

/**
 * The shopper's own review of a piece, on the order page or the piece's own page (anyone may review, owner 11 Dec
 * 2026): Write a review, or the review with where it stands, why it is not shown, our reply, and Change or Remove.
 * endpoint and extra say where it is sent; onChanged hears the store's answer after a write or a removal.
 */
export function OwnReview({
  review: r,
  canWrite,
  piece,
  endpoint,
  extra = {},
  onChanged,
}: {
  review: Review | null;
  canWrite: boolean;
  piece: ReviewPiece;
  endpoint: string;
  extra?: Record<string, string>;
  onChanged: (answer: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  // Each opening starts from the review as it is now.
  const [session, setSession] = useState(0);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");
  if (!r && !canWrite) return null;

  const openSheet = () => {
    setSession((s) => s + 1);
    setSaid("");
    setOpen(true);
  };
  const remove = async () => {
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...extra, remove: true }),
        credentials: "same-origin",
      });
      // Gone already (another tab, or a first tap whose answer was lost): it is what they asked for.
      if (!res.ok && res.status !== 404) {
        const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        setProblem(json?.error?.message || "That did not go through. Please try again in a moment.");
        return;
      }
      setSure(false);
      setSaid("Your review is removed.");
      onChanged(res.ok ? await res.json().catch(() => null) : null);
    } catch {
      setProblem("That did not go through. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-2">
      <p role="status" aria-live="polite" className={said ? "text-sm text-foreground" : "sr-only"}>
        {said}
      </p>
      {r ? (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <Stars value={r.stars} />
            <span className={FIELD_LABEL}>{REVIEW_STATE_WORDS[r.state]}</span>
          </p>
          <p className="text-sm text-pretty whitespace-pre-line text-foreground">{r.body}</p>
          {r.photos > 0 ? (
            <p className="text-sm text-muted-foreground">
              {r.photos === 1 ? "1 photo" : `${r.photos} photos`}
              {r.state === "shown" && !r.photos_shown ? ", kept off the page by our team" : ""}
            </p>
          ) : null}
          {r.reason ? <p className="text-sm text-pretty text-muted-foreground">{r.reason}</p> : null}
          {r.state === "waiting" ? <p className="text-sm text-muted-foreground">Our team reads it within two days.</p> : null}
          {r.reply ? (
            <p className="border-l border-border pl-3 text-sm text-pretty whitespace-pre-line text-foreground">
              <span className={cn(FIELD_LABEL, "mb-1 block")}>Our reply</span>
              {r.reply}
            </p>
          ) : null}
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
          {sure ? (
            <div className="flex flex-col gap-3 sm:flex-row">
              <p className="text-sm text-pretty text-foreground sm:self-center">Remove your review? It leaves the piece&apos;s page at once.</p>
              <button type="button" onClick={remove} disabled={busy} className={cn(OUTLINE_BUTTON, "sm:w-auto")}>
                <ButtonIcon label={busy ? "Removing" : "Yes, remove it"} />
                {busy ? "Removing" : "Yes, remove it"}
              </button>
              <button type="button" onClick={() => setSure(false)} disabled={busy} className={cn(TEXT_BUTTON, "sm:self-center")}>
                <ButtonIcon label="Keep it" />
                Keep it
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-x-6">
              {canWrite ? (
                <button type="button" onClick={openSheet} className={TEXT_BUTTON}>
                  <ButtonIcon label="Change your review" />
                  Change your review
                </button>
              ) : null}
              <button type="button" onClick={() => setSure(true)} className={TEXT_BUTTON}>
                <ButtonIcon label="Remove" />
                Remove
              </button>
            </div>
          )}
        </div>
      ) : (
        <button type="button" onClick={openSheet} className={cn(OUTLINE_BUTTON, "sm:w-auto sm:self-start")}>
          <ButtonIcon label="Write a review" />
          Write a review
        </button>
      )}
      {canWrite ? (
        <ReviewSheet
          key={session}
          piece={piece}
          before={r}
          endpoint={endpoint}
          extra={extra}
          open={open}
          onOpenChange={setOpen}
          onSent={(answer) => {
            setOpen(false);
            setSaid(r ? "Your change is with our team." : "Thank you. Your review is with our team.");
            onChanged(answer);
          }}
        />
      ) : null}
    </div>
  );
}
