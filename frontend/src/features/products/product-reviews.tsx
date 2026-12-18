"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";

import { FIELD_LABEL, OUTLINE_BUTTON } from "@/components/shared/solid-button";
import { Stars } from "@/components/shared/stars";
import { Avatar } from "@/features/account/avatar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { pictureFile } from "@/lib/pictures";
import { type Review, reviewAvatarSrc, reviewPhotoSrc, type ReviewsPage, reviewsPageSchema } from "@/lib/api/reviews";
import { cn } from "@/lib/utils";

import { MyReview } from "./my-review";
import { ButtonIcon } from "@/components/shared/button-icon";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The month a review was written, from its day: "December 2026". */
export function reviewMonth(day: string): string {
  const [y, m] = day.split("-").map(Number);
  return MONTHS[m - 1] ? `${MONTHS[m - 1]} ${y}` : "";
}

/** The line under the writer's name: that they bought it and the size kept (a buyer's review only), and the month. */
export function reviewByline(r: Pick<Review, "verified" | "size" | "written_on">): string {
  return [r.verified ? "Verified buyer" : "", r.verified && r.size ? `Size ${r.size}` : "", reviewMonth(r.written_on)].filter(Boolean).join(" · ");
}

/** How many reviews, in words. */
const countWords = (n: number) => `${n} ${n === 1 ? "review" : "reviews"}`;

const PROBLEM = "The next reviews could not load. Please try again.";

type Photo = { id: string; n: number; of: number; verified: boolean };

/**
 * Reviews on a piece's page (Phase 8c), in both designs: under the details, the stars on average once three or more
 * show, the shopper's own review or Write a review (anyone may review, owner 11 Dec 2026), then what people wrote as
 * quiet quotes in the display face, newest first, six at a time with Show more. Each has its stars, who wrote it
 * (their photo or first letter, "Aarav S.", owner 10 Dec 2026), Verified buyer and the size for a buyer's review, the
 * month, its photos (tap for a larger view) and our reply. With none shown yet, an invitation to be the first.
 */
export function ProductReviews({ slug, name, first }: { slug: string; name: string; first: ReviewsPage }) {
  const [reviews, setReviews] = useState(first.reviews);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  // The photo stays while the larger view closes, so it fades out with it.
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [viewing, setViewing] = useState(false);
  const openPhoto = useCallback((p: Photo) => {
    setPhoto(p);
    setViewing(true);
  }, []);
  const listRef = useRef<HTMLUListElement>(null);
  // After Show more, the first new review takes the focus, so a keyboard reader carries on where the list grew.
  const focusAt = useRef(-1);
  const sending = useRef(false);

  useEffect(() => {
    if (focusAt.current < 0) return;
    listRef.current?.querySelectorAll<HTMLElement>("li[data-review]")[focusAt.current]?.focus();
    focusAt.current = -1;
  }, [reviews]);

  const none = first.count === 0 || reviews.length === 0;

  const more = async () => {
    if (sending.current || !cursor) return;
    sending.current = true;
    setLoading(true);
    setProblem("");
    try {
      const res = await fetch(`/api/products/${slug}/reviews?cursor=${encodeURIComponent(cursor)}`);
      const page = res.ok ? reviewsPageSchema.safeParse(await res.json().catch(() => null)) : null;
      if (!page?.success) {
        setProblem(PROBLEM);
        return;
      }
      // A review shown again between two pages can come twice; it is kept once.
      const seen = new Set(reviews.map((r) => r.id));
      const fresh = page.data.reviews.filter((r) => !seen.has(r.id));
      if (fresh.length) focusAt.current = reviews.length;
      setReviews([...reviews, ...fresh]);
      setCursor(page.data.next_cursor);
    } catch {
      setProblem(PROBLEM);
    } finally {
      sending.current = false;
      setLoading(false);
    }
  };

  const headingId = "reviews-heading";

  return (
    <section id="reviews" aria-labelledby={headingId} className="container-page scroll-mt-28 border-t border-border py-12 md:py-20">
      <div className="mb-2 flex flex-col gap-3 md:mb-6 md:flex-row md:items-end md:justify-between">
        <h2 id={headingId} className="font-luxe text-[clamp(1.75rem,3.2vw,2.75rem)] leading-none font-light text-balance text-foreground">
          Reviews
        </h2>
        {first.average !== null ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span aria-hidden className="inline-flex">
              <Stars value={Math.round(first.average)} />
            </span>
            <span className="text-sm text-foreground">
              {first.average.toFixed(1)} out of 5
              <span className="text-muted-foreground">, from {countWords(first.count)}</span>
            </span>
          </p>
        ) : none ? null : (
          <p className="text-sm text-muted-foreground">{countWords(first.count)}</p>
        )}
      </div>
      {none ? <p className="mb-6 max-w-xl text-pretty text-muted-foreground">No reviews yet. Be the first to say how it wears.</p> : null}
      <div className="mb-8 md:mb-10">
        <MyReview slug={slug} name={name} />
      </div>
      {none ? null : (
        <ul ref={listRef} className="grid gap-x-16 md:grid-cols-2">
          {reviews.map((r) => (
            <ReviewItem key={r.id} review={r} onPhoto={openPhoto} />
          ))}
        </ul>
      )}
      {problem || cursor ? (
        <div className="mt-6 flex flex-col items-start gap-3">
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
          {cursor ? (
            <button type="button" onClick={more} disabled={loading} aria-busy={loading} className={cn(OUTLINE_BUTTON, "sm:w-auto")}>
              <ButtonIcon label={loading ? "Loading" : "Show more"} />
              {loading ? "Loading" : "Show more"}
            </button>
          ) : null}
        </div>
      ) : null}
      <Sheet open={viewing} onOpenChange={setViewing}>
        <SheetContent side="bottom" className="max-h-[92dvh] items-center gap-0 px-4 pt-14 pb-6">
          <SheetTitle className="sr-only">{photo ? `Photo ${photo.n} of ${photo.of}${photo.verified ? " from a verified buyer" : ""}` : "Photo"}</SheetTitle>
          {photo ? (
            // A buyer's photo, passed through by the store as it is kept, so a plain img. Its box is set before the photo
            // arrives (a buyer's photo can be any shape), so the sheet opens at its full height and never jumps.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={reviewPhotoSrc(photo.id, photo.n)}
              alt={`Photo ${photo.n} of ${photo.of} of ${name}${photo.verified ? ", from a verified buyer" : ""}`}
              className="h-[min(76dvh,125vw)] w-full max-w-2xl object-contain"
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </section>
  );
}

/** One review: its stars, the words as a quote, who and when, its photos and our reply. */
const ReviewItem = memo(function ReviewItem({ review: r, onPhoto }: { review: Review; onPhoto: (p: Photo) => void }) {
  return (
    <li data-review tabIndex={-1} className="flex flex-col gap-4 border-t border-border py-8 outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Stars value={r.stars} />
      <blockquote className="font-luxe text-xl leading-snug font-light text-pretty whitespace-pre-line text-foreground md:text-2xl">{r.body}</blockquote>
      <div className="flex items-center gap-3">
        <Avatar mark="" src={pictureFile(r.picture) ?? reviewAvatarSrc(r.id)} name={r.name} hasPhoto={r.avatar || pictureFile(r.picture) !== null} className="size-10 shrink-0 text-base" />
        <div className="flex min-w-0 flex-col gap-0.5">
          {r.name ? <p className="truncate text-sm text-foreground">{r.name}</p> : null}
          <p className={FIELD_LABEL}>{reviewByline(r)}</p>
        </div>
      </div>
      {r.photos > 0 ? (
        <div className="flex gap-2">
          {Array.from({ length: r.photos }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => onPhoto({ id: r.id, n, of: r.photos, verified: r.verified })}
              aria-label={`See photo ${n} of ${r.photos} larger`}
              className="size-16 overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 v2:rounded-lg"
            >
              {/* A buyer's photo, passed through by the store as it is kept, so a plain img. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={reviewPhotoSrc(r.id, n)} alt="" loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
      {r.reply ? (
        <div className="border-l border-border pl-4">
          <p className={cn(FIELD_LABEL, "mb-1")}>Our reply</p>
          <p className="text-sm leading-relaxed text-pretty whitespace-pre-line text-foreground">{r.reply}</p>
        </div>
      ) : null}
    </li>
  );
});
