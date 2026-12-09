-- Return or exchange (Phase 5b1): the shopper's request on a delivered order, its pieces and photos.

-- name: ReturnableLines :many
-- The pieces of one order, and whether each is already in a request that was not refused or called off: a piece
-- is returned or exchanged once.
SELECT ol.id, ol.variant_id, ol.quantity, ol.size,
       EXISTS (SELECT 1 FROM commerce.return_lines rl JOIN commerce.return_requests rr ON rr.id = rl.request_id
                WHERE rl.order_line_id = ol.id AND rr.state NOT IN ('refused', 'called_off'))::boolean AS in_return
FROM commerce.order_lines ol
WHERE ol.order_id = sqlc.arg(order_id)::uuid;

-- name: ExchangeSizes :many
-- The other sizes of each piece of one order, the same piece in the same colour, with what is free to hold now.
SELECT ol.variant_id AS line_variant_id, v.id, v.size, v.available
FROM commerce.order_lines ol
JOIN catalog_public.variants_v1 o ON o.id = ol.variant_id
JOIN catalog_public.variants_v1 v ON v.product_id = o.product_id AND v.colour IS NOT DISTINCT FROM o.colour AND v.id <> o.id
WHERE ol.order_id = sqlc.arg(order_id)::uuid
ORDER BY ol.variant_id, v.position, v.size;

-- name: AskReturn :one
-- A new request; the exchange order's id is made now when a piece changes size, so its sizes are held under it.
INSERT INTO commerce.return_requests (order_id, exchange_order_id)
VALUES (sqlc.arg(order_id)::uuid, CASE WHEN sqlc.arg(exchange)::boolean THEN uuidv7() END)
RETURNING id, number;

-- name: AddReturnLine :exec
INSERT INTO commerce.return_lines (request_id, order_line_id, quantity, reason, new_variant_id, new_size)
VALUES (sqlc.arg(request_id)::uuid, sqlc.arg(order_line_id)::uuid, sqlc.arg(quantity)::integer, sqlc.arg(reason)::text,
        sqlc.narg(new_variant_id)::uuid, sqlc.arg(new_size)::text);

-- name: AddReturnPhoto :exec
INSERT INTO commerce.return_photos (request_id, position, image)
VALUES (sqlc.arg(request_id)::uuid, sqlc.arg(position)::smallint, sqlc.arg(image)::bytea);

-- name: HoldReturnSizes :one
SELECT commerce.hold_return_sizes(sqlc.arg(request_id)::uuid)::integer AS held;

-- name: CallOffReturn :one
-- The shopper calls their own request off, while it waits or is approved and no pickup is booked.
UPDATE commerce.return_requests SET state = 'called_off', closed_at = now(), updated_at = now()
WHERE order_id = sqlc.arg(order_id)::uuid AND number = sqlc.arg(number)::text AND state IN ('asked', 'approved')
RETURNING id;

-- name: ReleaseReturnSizes :one
SELECT commerce.release_return_sizes(sqlc.arg(request_id)::uuid)::integer AS released;

-- name: OrderReturns :many
-- The requests of one order, the newest first, with how many photos came with each.
SELECT rr.id, rr.number, rr.state, rr.refuse_reason, rr.asked_at, rr.closed_at,
       (SELECT count(*) FROM commerce.return_photos p WHERE p.request_id = rr.id)::integer AS photos
FROM commerce.return_requests rr
WHERE rr.order_id = sqlc.arg(order_id)::uuid
ORDER BY rr.asked_at DESC;

-- name: OrderReturnLines :many
SELECT rl.request_id, ol.product_name, ol.size, rl.quantity, rl.reason, rl.new_size
FROM commerce.return_lines rl
JOIN commerce.return_requests rr ON rr.id = rl.request_id
JOIN commerce.order_lines ol ON ol.id = rl.order_line_id
WHERE rr.order_id = sqlc.arg(order_id)::uuid
ORDER BY rl.id;

-- name: ReturnForMail :one
-- The newest request of an order, for its email.
SELECT number FROM commerce.return_requests WHERE order_id = sqlc.arg(order_id)::uuid ORDER BY asked_at DESC LIMIT 1;

-- name: ReturnWindowOpen :one
-- Whether the order takes a request now: delivered, and before the eighth day after delivery begins, IST.
SELECT EXISTS (SELECT 1 FROM commerce.orders o
                WHERE o.id = sqlc.arg(order_id)::uuid AND o.status = 'delivered' AND o.delivered_at IS NOT NULL
                  AND now() < (((o.delivered_at AT TIME ZONE 'Asia/Kolkata')::date + 8)::timestamp AT TIME ZONE 'Asia/Kolkata'))::boolean AS open;

-- name: ApproveReturn :one
-- Mission Control approves a waiting request (5b2): the pickup is booked next (5b3).
UPDATE commerce.return_requests
SET state = 'approved', decided_by = sqlc.arg(actor)::text, decided_at = now(), updated_at = now()
WHERE order_id = sqlc.arg(order_id)::uuid AND number = sqlc.arg(number)::text AND state = 'asked'
RETURNING id;

-- name: RefuseReturn :one
-- Mission Control refuses a request that waits or is approved with no pickup booked yet, with words the shopper
-- reads; the caller lets the held sizes go in the same transaction.
UPDATE commerce.return_requests
SET state = 'refused', refuse_reason = sqlc.arg(reason)::text, decided_by = sqlc.arg(actor)::text, decided_at = now(),
    updated_at = now(), closed_at = now()
WHERE order_id = sqlc.arg(order_id)::uuid AND number = sqlc.arg(number)::text AND state IN ('asked', 'approved')
RETURNING id;
