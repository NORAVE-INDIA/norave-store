# Reviews

How a buyer reviews a piece and how the product page shows reviews (Phase 8, built 10 Dec 2026, plan in the workspace: `08-strategy/tech/PHASE-8-REVIEWS-PLAN.md`). This page covers the store's side. Mission Control's side (the Reviews page, approving, hiding, replying, who may do each) is in Mission Control's `docs/REVIEWS.md`.

## Who may review

- The signed in buyer of a delivered piece they kept: the order is delivered and the line is not in a return that was not refused or called off. One review per order line. The rule is one database function, `commerce.line_went_back` (00051), which Mission Control reads too.
- A piece no longer sold on the store cannot be reviewed (409 `PIECE_NOT_SOLD`).
- 10 writes or changes an hour per person, counted in `commerce.review_writes` (00050), so removing and writing again still counts.
- No reward for a review, ever: reviews stay honest (BIS IS 19000:2022 and Google's review rules: verified buyers, never edited, negative ones shown, the rules published).

## Writing (8a)

- On the order page, in both designs, each piece that may be reviewed has **Write a review**: a sheet with five star buttons (each with a label), words (3 to 1,000 letters, plain text, never links or Markdown; the count never names the minimum, Send simply waits for a few letters, owner 11 Dec 2026) with a count, and up to 5 photos (each sent at most 135 KB so five fit one request, migration 00054). Anyone signed in may also review a piece from its own page without an order: name and month only, never "Verified buyer"; a buyer who kept the piece is sent to their order, and that review takes the earlier one's place (migration 00053).
- Photos are made smaller in the browser like return photos, then decoded and saved again as JPEG on the server, which drops hidden details (a phone's location).
- A written review shows where it stands: Waiting to be checked, Shown on the product page, Not shown with the team's reason, or "The piece went back to us, so its review is not shown." **Change** sends it back to waiting; **Remove** takes it off the store at once and keeps nothing.
- Track your order (guests and the emailed link) never shows reviews.
- Deleting the account removes its reviews, their photos, the write log and the review requests yes (`commerce.delete_shopper`).
- Live event "Wrote a review" (the piece and the stars).

## The product page (8c)

- Under the details, in both designs: the average ("4.6 out of 5") only from 3 shown reviews, then the reviews as quiet quotes, newest first, 6 at a time with Show more.
- Each shows the writer as first name and last initial ("Aarav S.") with their account photo (fetched by the store and kept briefly, so a shopper's browser never asks Google) or their first letter, "Verified buyer", the size, the month, its photos (a larger view that closes with Esc or its button) and NORAVÉ's reply.
- Only shown reviews and their photos are served to shoppers, kept a minute at the edge, so a review the team hides is gone within it.
- Structured data: `Review` items from shown reviews, `AggregateRating` only from 3.

## The request email (8d)

- Mission Control's journey "Asks for a review" sends it (off until an owner or admin switches it on). It goes on the channel `reviews`: the buyer gets it unless they turned off **Ask me to review what I bought** in Message choices or used the email's unsubscribe link; both are recorded.

## Team answers

Mission Control answers through the signed call `POST /internal/v1/reviews/{id}/{action}` (approve, approve_words, hide, reply). Every answer carries the `updated_at` it read; if the buyer changed the review since, the store refuses with 409 so the team reads the new words first. Hiding keeps the photos choice, so Show again never brings back photos that were held back.

## The review rules

The hide reasons (abuse or hate, personal details, not about the piece, advertising) and the photo rule are written for shoppers on the store's review rules page, made in the page builder (draft 8e, published on the owner's yes).

## How it fits, from buyers (U5, 19 Dec 2026)

A buyer reviewing a piece with sizes from their order is asked "How did it fit?": Small, True to size or Large, optional, chosen again to take it back. It is kept in `commerce.reviews.fit` (00056: `''`, `small`, `true`, `large`). The store refuses an answer on a review from the piece's page or on a piece without sizes (`FIT_NOT_ASKED`, on the `fit` field). The reviews answer of `GET /v1/products/{slug}/reviews` carries `fit` (how many shown reviews said each), so hiding a review moves it exactly as it moves the count. The product page and its size guide say "Most buyers say it fits true to size, 5 of 7." (or runs small, or runs large) once at least 3 answered and one answer holds 60 percent or more, after Mission Control's fit note. The `review_written` event carries `fit`.
