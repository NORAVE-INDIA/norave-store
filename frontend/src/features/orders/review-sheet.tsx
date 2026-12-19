"use client";

import { useId, useState } from "react";

import { ChoiceChips } from "@/components/shared/choice-chips";
import { StarPicker } from "@/components/shared/stars";
import { BOTTOM_SHEET, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { track } from "@/lib/analytics/track";
import { type LineReview, MAX_REVIEW_PHOTOS, REVIEW_LETTERS, REVIEW_PHOTO_BYTES } from "@/lib/api/checkout";
import { goWelcome } from "@/features/account/send";
import { cn } from "@/lib/utils";

import { type Photo, PhotoPicker } from "./photo-picker";
import { ButtonIcon } from "@/components/shared/button-icon";

/** How it fitted (U5), asked only of a piece with sizes. */
const FITS = [
  { value: "small", label: "Small" },
  { value: "true", label: "True to size" },
  { value: "large", label: "Large" },
] as const;

/** The piece reviewed, as the sheet names it: its slug for the review_written event. */
export type ReviewPiece = { name: string; size: string; slug: string };

/**
 * The letters a review's words count, as the store API counts them (cleanWords): invisible and control characters
 * dropped, each line with one space between words and its ends trimmed, at most one empty line between paragraphs.
 */
export function reviewLetters(body: string): number {
  const lines = body
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]|\p{Cf}/gu, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim());
  return [...lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()].length;
}

/**
 * Write a review (Phase 8) of one piece: stars, a few words and up to three photos, sent to endpoint with extra
 * (the order page names the piece's variant; a piece's own page needs nothing more). A review written before opens
 * with its stars and words, and its photos stay unless new ones are chosen or the box is unticked. Every review is
 * read by the team before it shows. onSent hears the store's answer.
 */
export function ReviewSheet({
  piece,
  before,
  endpoint,
  extra = {},
  open,
  onOpenChange,
  onSent,
}: {
  piece: ReviewPiece;
  before: LineReview | null;
  endpoint: string;
  extra?: Record<string, string>;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSent: (answer: unknown) => void;
}) {
  const [stars, setStars] = useState(before?.stars ?? 0);
  const [body, setBody] = useState(before?.body ?? "");
  const [fit, setFit] = useState<string>(before?.fit ?? "");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [keepPhotos, setKeepPhotos] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState("");
  // The account has no name yet (a page left open from before the welcome): the words stay until they choose to go.
  const [nameFirst, setNameFirst] = useState(false);
  const words = useId();
  const count = useId();
  const fitLabel = useId();
  const letters = reviewLetters(body);
  const ready = stars > 0 && letters >= REVIEW_LETTERS.min && letters <= REVIEW_LETTERS.max;
  const kept = before && before.photos > 0 && photos.length === 0 ? before.photos : 0;

  const send = async () => {
    if (!ready) return;
    setBusy(true);
    setProblem("");
    setNameFirst(false);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...extra, stars, body, ...(piece.size ? { fit } : {}), photos: photos.map((p) => p.data), keep_photos: photos.length === 0 && keepPhotos }),
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as unknown;
      if (!res.ok) {
        const error = (json as { error?: { code?: string; message?: string } } | null)?.error;
        setNameFirst(error?.code === "NAME_NEEDED");
        setProblem(error?.message || "That did not go through. Please try again in a moment.");
        return;
      }
      // Live in Mission Control shows the piece and its stars; the words never leave the order.
      track("review_written", { slug: piece.slug, stars, ...(piece.size && fit ? { fit } : {}) });
      setPhotos([]);
      onSent(json);
    } catch {
      setProblem("That did not go through. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <SheetContent side="bottom" className={cn(BOTTOM_SHEET, "max-h-[92dvh] overflow-y-auto")}>
        <div className="flex flex-col gap-2">
          <SheetTitle className="font-luxe text-3xl font-light text-ink">{before ? "Change your review" : "Write a review"}</SheetTitle>
          <SheetDescription className="text-sm text-pretty text-muted-foreground">
            {piece.name}
            {piece.size ? `, size ${piece.size}` : ""}. Our team reads every review before it shows on the piece&apos;s page, and we show honest reviews whether they are glowing or not.
          </SheetDescription>
        </div>
        <fieldset className="flex flex-col gap-6" disabled={busy}>
          <legend className="sr-only">Your review</legend>
          <div className="flex flex-col gap-2">
            <p className={FIELD_LABEL}>Your stars</p>
            <StarPicker value={stars} onChange={setStars} disabled={busy} />
          </div>
          {piece.size ? <ChoiceChips id={fitLabel} title="How did it fit?" items={FITS} value={fit} disabled={busy} onPick={setFit} /> : null}
          <div className="flex flex-col gap-2">
            <label htmlFor={words} className={FIELD_LABEL}>
              Your words
            </label>
            <textarea
              id={words}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              maxLength={REVIEW_LETTERS.max * 2}
              aria-describedby={count}
              placeholder="How it fits, how it feels, how it wears."
              className="min-h-32 w-full resize-y border border-border bg-transparent p-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:outline-none v2:rounded-inner"
            />
            <p id={count} className={cn("text-sm tabular-nums", letters > REVIEW_LETTERS.max ? "text-destructive" : "text-muted-foreground")}>
              {`${letters.toLocaleString("en-IN")} of ${REVIEW_LETTERS.max.toLocaleString("en-IN")} letters`}
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <p className={FIELD_LABEL}>Photos, if you like</p>
            <p className="text-sm text-pretty text-muted-foreground">Up to {MAX_REVIEW_PHOTOS} photos of the piece. They show with your review once our team has read it.</p>
            {kept ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
                <input type="checkbox" checked={keepPhotos} onChange={(e) => setKeepPhotos(e.target.checked)} className="size-4 accent-foreground" />
                Keep the {kept === 1 ? "photo" : `${kept} photos`} you added before
              </label>
            ) : null}
            <PhotoPicker photos={photos} setPhotos={setPhotos} max={MAX_REVIEW_PHOTOS} limit={REVIEW_PHOTO_BYTES} busy={busy} onReading={setReading} onProblem={setProblem} />
          </div>
        </fieldset>
        <p className="text-sm text-pretty text-muted-foreground">It shows with your first name, the first letter of your last name and your account photo.</p>
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        {nameFirst ? (
          <button type="button" onClick={goWelcome} className={TEXT_BUTTON}>
            <ButtonIcon label="Add your name" />
            Add your name
          </button>
        ) : null}
        <button type="button" onClick={send} disabled={busy || reading || !ready} className={SOLID_BUTTON}>
          <ButtonIcon label={busy ? "Sending" : before ? "Send the change" : "Send review"} />
          {busy ? "Sending" : before ? "Send the change" : "Send review"}
        </button>
      </SheetContent>
    </Sheet>
  );
}
