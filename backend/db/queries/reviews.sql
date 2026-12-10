-- Reviews (Phase 8): the buyer writes, changes or removes one review per piece they kept (8a).

-- name: ReviewLines :many
-- The pieces of one order with whether the order is delivered, whether each piece went back (a request that was not
-- refused or called off), the piece's product today, and its review when there is one: the order page's Write a
-- review and the review's state. A piece is kept while its order is delivered and it never went back.
SELECT ol.id, ol.variant_id, v.product_id, (o.status = 'delivered')::boolean AS delivered,
       EXISTS (SELECT 1 FROM commerce.return_lines rl JOIN commerce.return_requests rr ON rr.id = rl.request_id
                WHERE rl.order_line_id = ol.id AND rr.state NOT IN ('refused', 'called_off'))::boolean AS in_return,
       r.id AS review_id, r.stars, r.body, r.state, r.hide_reason, r.photos_shown, r.reply, r.written_at,
       (SELECT count(*) FROM commerce.review_photos p WHERE p.review_id = r.id)::integer AS photos
FROM commerce.order_lines ol
JOIN commerce.orders o ON o.id = ol.order_id
LEFT JOIN catalog_public.variants_v2 v ON v.id = ol.variant_id
LEFT JOIN commerce.reviews r ON r.order_line_id = ol.id
WHERE ol.order_id = sqlc.arg(order_id)::uuid
ORDER BY ol.id;

-- name: ReviewWritesLastHour :one
-- How many reviews the person wrote or changed in the last hour: at most 10.
SELECT count(*)::integer FROM commerce.reviews
WHERE customer_id = sqlc.arg(customer_id)::uuid AND updated_at > now() - interval '1 hour';

-- name: WriteReview :one
-- Writes the piece's review, or changes the buyer's own: a change waits for the team again, and is shown with its
-- photos once approved. The team's answer stays.
INSERT INTO commerce.reviews (order_line_id, order_id, customer_id, product_id, stars, body)
VALUES (sqlc.arg(order_line_id)::uuid, sqlc.arg(order_id)::uuid, sqlc.arg(customer_id)::uuid, sqlc.arg(product_id)::uuid,
        sqlc.arg(stars)::smallint, sqlc.arg(body)::text)
ON CONFLICT (order_line_id) DO UPDATE
SET stars = excluded.stars, body = excluded.body, state = 'waiting', hide_reason = '', photos_shown = true, updated_at = now()
WHERE commerce.reviews.customer_id = excluded.customer_id
RETURNING id;

-- name: DropReviewPhotos :exec
DELETE FROM commerce.review_photos WHERE review_id = sqlc.arg(review_id)::uuid;

-- name: AddReviewPhoto :exec
INSERT INTO commerce.review_photos (review_id, position, image)
VALUES (sqlc.arg(review_id)::uuid, sqlc.arg(position)::smallint, sqlc.arg(image)::bytea);

-- name: RemoveReview :execrows
-- The buyer removes their own review; its photos go with it.
DELETE FROM commerce.reviews
WHERE order_line_id = sqlc.arg(order_line_id)::uuid AND customer_id = sqlc.arg(customer_id)::uuid;
