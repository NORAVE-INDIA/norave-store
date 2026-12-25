-- Reviews (Phase 8): the buyer writes, changes or removes one review per piece they kept (8a).

-- name: ReviewLines :many
-- The pieces of one order with whether the order is delivered, whether each piece went back (a request that was not
-- refused or called off), the piece's product today, and its review when there is one: the order page's Write a
-- review and the review's state. A piece is kept while its order is delivered and it never went back.
SELECT ol.id, ol.variant_id, v.product_id, (o.status = 'delivered')::boolean AS delivered,
       commerce.line_went_back(ol.id)::boolean AS in_return, ol.size,
       r.id AS review_id, r.stars, r.body, r.fit, r.state, r.hide_reason, r.photos_shown, r.reply, r.written_at,
       (SELECT count(*) FROM commerce.review_photos p WHERE p.review_id = r.id)::integer AS photos
FROM commerce.order_lines ol
JOIN commerce.orders o ON o.id = ol.order_id
LEFT JOIN catalog_public.variants_v3 v ON v.id = ol.variant_id
LEFT JOIN commerce.reviews r ON r.order_line_id = ol.id
WHERE ol.order_id = sqlc.arg(order_id)::uuid
ORDER BY ol.id;

-- name: ReviewWritesLastHour :one
-- How many times the person wrote or changed a review in the last hour: at most 10.
SELECT count(*)::integer FROM commerce.review_writes
WHERE customer_id = sqlc.arg(customer_id)::uuid AND written_at > now() - interval '1 hour';

-- name: NoteReviewWrite :exec
-- Notes one write for the hourly limit; the person's notes older than an hour go.
WITH gone AS (
    DELETE FROM commerce.review_writes WHERE customer_id = sqlc.arg(customer_id)::uuid AND written_at <= now() - interval '1 hour'
)
INSERT INTO commerce.review_writes (customer_id) VALUES (sqlc.arg(customer_id)::uuid);

-- name: WriteReview :one
-- Writes the piece's review, or changes the buyer's own: a change waits for the team again, and is shown with its
-- photos once approved. The team's answer stays. fit is how it fitted (U5), '' for no answer.
INSERT INTO commerce.reviews (order_line_id, order_id, customer_id, product_id, stars, body, fit)
VALUES (sqlc.arg(order_line_id)::uuid, sqlc.arg(order_id)::uuid, sqlc.arg(customer_id)::uuid, sqlc.arg(product_id)::uuid,
        sqlc.arg(stars)::smallint, sqlc.arg(body)::text, sqlc.arg(fit)::text)
ON CONFLICT (order_line_id) DO UPDATE
SET stars = excluded.stars, body = excluded.body, fit = excluded.fit, state = 'waiting', hide_reason = '', photos_shown = true, updated_at = now()
WHERE commerce.reviews.customer_id = excluded.customer_id
RETURNING id;

-- name: AdoptOpenReview :exec
-- A buyer reviews a piece they kept after reviewing it from its page without an order (00053): the earlier review
-- becomes this line's, so the write below changes it (its photos stay unless new ones come) and it shows as a
-- verified buyer's once the team reads it again. Nothing when the line has its own review already.
UPDATE commerce.reviews
SET order_line_id = sqlc.arg(order_line_id)::uuid, order_id = sqlc.arg(order_id)::uuid
WHERE customer_id = sqlc.arg(customer_id)::uuid AND product_id = sqlc.arg(product_id)::uuid AND order_line_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM commerce.reviews x WHERE x.order_line_id = sqlc.arg(order_line_id)::uuid);

-- name: OpenReview :one
-- The person's review of a piece written without an order, as its page shows it to them; none when there is none.
SELECT r.id, r.stars, r.body, r.state, r.hide_reason, r.photos_shown, r.reply, r.written_at,
       (SELECT count(*) FROM commerce.review_photos p WHERE p.review_id = r.id)::integer AS photos
FROM commerce.reviews r
WHERE r.customer_id = sqlc.arg(customer_id)::uuid AND r.product_id = sqlc.arg(product_id)::uuid AND r.order_line_id IS NULL;

-- name: KeptOrderOfProduct :one
-- The newest order in which the person kept this piece (delivered, never sent back), so its page sends them to review
-- it there as a verified buyer; none when they have not.
SELECT o.number
FROM commerce.order_lines ol
JOIN commerce.orders o ON o.id = ol.order_id
JOIN catalog_public.variants_v3 v ON v.id = ol.variant_id
WHERE o.customer_id = sqlc.arg(customer_id)::uuid AND v.product_id = sqlc.arg(product_id)::uuid AND o.status = 'delivered'
  AND NOT commerce.line_went_back(ol.id)
ORDER BY o.created_at DESC
LIMIT 1;

-- name: WriteOpenReview :one
-- Writes the person's review of a piece without an order, or changes it: a change waits for the team again.
INSERT INTO commerce.reviews (customer_id, product_id, stars, body)
VALUES (sqlc.arg(customer_id)::uuid, sqlc.arg(product_id)::uuid, sqlc.arg(stars)::smallint, sqlc.arg(body)::text)
ON CONFLICT (customer_id, product_id) WHERE order_line_id IS NULL DO UPDATE
SET stars = excluded.stars, body = excluded.body, state = 'waiting', hide_reason = '', photos_shown = true, updated_at = now()
RETURNING id;

-- name: RemoveOpenReview :execrows
-- The person removes their review of a piece written without an order; its photos go with it.
DELETE FROM commerce.reviews
WHERE customer_id = sqlc.arg(customer_id)::uuid AND product_id = sqlc.arg(product_id)::uuid AND order_line_id IS NULL;

-- name: DropReviewPhotos :exec
DELETE FROM commerce.review_photos WHERE review_id = sqlc.arg(review_id)::uuid;

-- name: AddReviewPhoto :exec
INSERT INTO commerce.review_photos (review_id, position, image)
VALUES (sqlc.arg(review_id)::uuid, sqlc.arg(position)::smallint, sqlc.arg(image)::bytea);

-- name: RemoveReview :execrows
-- The buyer removes their own review; its photos go with it.
DELETE FROM commerce.reviews
WHERE order_line_id = sqlc.arg(order_line_id)::uuid AND customer_id = sqlc.arg(customer_id)::uuid;

-- name: ReviewForTeam :one
-- One review as Mission Control decides on it (8b), held until the decision is written: its order, for the live order
-- page, and when the buyer last wrote it, so the team never answers words it has not read.
SELECT id, order_id, updated_at FROM commerce.reviews WHERE id = sqlc.arg(id)::uuid FOR UPDATE;

-- name: DecideReview :exec
-- The team's decision: shown (with or without the photos) or hidden for a reason from the published rules. Hiding
-- keeps the photos choice, so Show again brings the review back as it was.
UPDATE commerce.reviews
SET state = sqlc.arg(state)::text, hide_reason = sqlc.arg(hide_reason)::text,
    photos_shown = CASE WHEN sqlc.arg(state)::text = 'hidden' THEN photos_shown ELSE sqlc.arg(photos_shown)::boolean END,
    decided_at = now(), decided_by = sqlc.arg(actor)::text
WHERE id = sqlc.arg(id)::uuid;

-- name: ReplyToReview :exec
-- NORAVÉ's one reply, written, changed or removed (empty); it shows under the review while the review is shown.
UPDATE commerce.reviews
SET reply = sqlc.arg(reply)::text, replied_at = CASE WHEN sqlc.arg(reply)::text = '' THEN NULL ELSE now() END
WHERE id = sqlc.arg(id)::uuid;

-- The product page (8c). A review shows while the team shows it and, for a buyer's review, its order is delivered and
-- its piece never went back (commerce.line_went_back, 00051): the same kept rule as the order page. A review written
-- without an order (00053) has no such rule; verified says which kind it is.

-- name: ProductReviewSummary :one
-- How many reviews the piece shows, and their average stars; and how the shown buyers' reviews say it fits (U5): a
-- review from the piece's page has no fit answer.
SELECT count(*)::integer AS count, coalesce(avg(r.stars), 0)::float8 AS average,
       count(*) FILTER (WHERE r.fit = 'small')::integer AS fit_small,
       count(*) FILTER (WHERE r.fit = 'true')::integer AS fit_true,
       count(*) FILTER (WHERE r.fit = 'large')::integer AS fit_large
FROM commerce.reviews r
LEFT JOIN commerce.orders o ON o.id = r.order_id
WHERE r.product_id = sqlc.arg(product_id)::uuid AND r.state = 'shown'
  AND (r.order_id IS NULL OR (o.status = 'delivered' AND NOT commerce.line_went_back(r.order_line_id)));

-- name: ProductReviews :many
-- One page of the piece's reviews, newest first, after the cursor (none for the first page): the words, the size
-- bought, the photos when the team showed them, and NORAVÉ's reply; who wrote it by their name (the page shows the
-- first name and the last name's first letter, owner 10 Dec 2026) and whether they have a photo: their own, or
-- Google's when they chose no picture (onboarding, 00055). A NORAVÉ picture comes as its name; the initial is no photo.
SELECT r.id, r.stars, r.body, r.reply, r.written_at, coalesce(ol.size, '')::text AS size, coalesce(c.full_name, '')::text AS full_name,
       (CASE WHEN pr.picture IS NULL THEN coalesce(c.photo_url, '') <> '' ELSE pr.picture = 'upload' END)::boolean AS has_photo,
       (CASE WHEN pr.picture LIKE 'set:%' THEN pr.picture ELSE '' END)::text AS picture,
       (r.order_line_id IS NOT NULL)::boolean AS verified,
       CASE WHEN r.photos_shown THEN (SELECT count(*) FROM commerce.review_photos p WHERE p.review_id = r.id) ELSE 0 END::integer AS photos
FROM commerce.reviews r
LEFT JOIN commerce.orders o ON o.id = r.order_id
LEFT JOIN commerce.order_lines ol ON ol.id = r.order_line_id
JOIN commerce.customers c ON c.id = r.customer_id
LEFT JOIN commerce.customer_profiles pr ON pr.customer_id = r.customer_id
WHERE r.product_id = sqlc.arg(product_id)::uuid AND r.state = 'shown'
  AND (r.order_id IS NULL OR (o.status = 'delivered' AND NOT commerce.line_went_back(r.order_line_id)))
  AND (sqlc.narg(after_at)::timestamptz IS NULL OR (r.written_at, r.id) < (sqlc.narg(after_at)::timestamptz, sqlc.narg(after_id)::uuid))
ORDER BY r.written_at DESC, r.id DESC
LIMIT sqlc.arg(page_size)::integer;

-- name: PublicReviewPhoto :one
-- One photo of a review the product page shows with its photos; nothing for any other.
SELECT p.image
FROM commerce.review_photos p
JOIN commerce.reviews r ON r.id = p.review_id AND r.state = 'shown' AND r.photos_shown
LEFT JOIN commerce.orders o ON o.id = r.order_id
WHERE p.review_id = sqlc.arg(review_id)::uuid AND p.position = sqlc.arg(position)::smallint
  AND (r.order_id IS NULL OR (o.status = 'delivered' AND NOT commerce.line_went_back(r.order_line_id)));

-- name: PublicReviewAuthorPhoto :one
-- The photo of who wrote a review the product page shows, for its small picture; nothing for any other: their own
-- photo when they chose it, else Google's address when they chose no picture.
SELECT (CASE WHEN pr.picture IS NULL THEN coalesce(c.photo_url, '') ELSE '' END)::text AS photo_url,
       (CASE WHEN pr.picture = 'upload' THEN pr.photo END)::bytea AS photo
FROM commerce.reviews r
JOIN commerce.customers c ON c.id = r.customer_id
LEFT JOIN commerce.customer_profiles pr ON pr.customer_id = r.customer_id
LEFT JOIN commerce.orders o ON o.id = r.order_id
WHERE r.id = sqlc.arg(review_id)::uuid AND r.state = 'shown'
  AND (r.order_id IS NULL OR (o.status = 'delivered' AND NOT commerce.line_went_back(r.order_line_id)));
