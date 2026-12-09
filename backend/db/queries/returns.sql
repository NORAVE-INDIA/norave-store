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
SELECT rr.id, rr.number, rr.state, rr.refuse_reason, rr.asked_at, rr.closed_at, rr.pickup_courier, rr.pickup_awb, rr.pickup_on,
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

-- name: MarkReturnArrived :one
-- Mission Control checked a piece of the request in (5b4), so it is with us whatever the courier says. Already
-- arrived stays arrived, so checking a second piece is fine.
UPDATE commerce.return_requests
SET state = 'arrived', updated_at = now()
WHERE order_id = sqlc.arg(order_id)::uuid AND number = sqlc.arg(number)::text
  AND state IN ('approved', 'pickup_booked', 'on_its_way', 'arrived')
RETURNING id;

-- name: BookReturnPickup :one
-- Mission Control booked the pickup of an approved request (5b3). Sent again with the same tracking number (a retry,
-- or a new pickup day after Ask for the pickup again) it only takes the newer day; first is true the first time, when
-- the shopper is emailed.
UPDATE commerce.return_requests
SET state = 'pickup_booked', pickup_courier = sqlc.arg(courier)::text, pickup_awb = coalesce(pickup_awb, sqlc.arg(awb)::text),
    pickup_on = coalesce(sqlc.narg(pickup_on)::date, pickup_on), pickup_booked_at = coalesce(pickup_booked_at, now()), updated_at = now()
WHERE order_id = sqlc.arg(order_id)::uuid AND number = sqlc.arg(number)::text
  AND (state = 'approved' OR (state = 'pickup_booked' AND lower(pickup_awb) = lower(sqlc.arg(awb)::text)))
RETURNING id, (pickup_booked_at = now())::boolean AS first;

-- name: ReturnByPickupAWB :one
-- The return pickup a tracking number belongs to, while it is on its way to us.
SELECT id, order_id, number, state FROM commerce.return_requests
WHERE lower(pickup_awb) = lower(sqlc.arg(awb)::text) AND state IN ('pickup_booked', 'on_its_way', 'arrived')
ORDER BY pickup_booked_at DESC LIMIT 1;

-- name: SaveReturnTracking :one
-- Shiprocket's news on a return pickup: its step moves only with a scan as new as the last one; picked up or on the
-- road moves the request to on_its_way, delivered to us to arrived. Other steps (a failed pickup) leave it be.
UPDATE commerce.return_requests
SET pickup_step = CASE WHEN sqlc.arg(step)::text <> '' AND (pickup_scan_at IS NULL OR sqlc.narg(scan_at)::timestamptz IS NULL
                                                            OR sqlc.narg(scan_at)::timestamptz >= pickup_scan_at)
                       THEN sqlc.arg(step)::text ELSE pickup_step END,
    pickup_scan_at = greatest(pickup_scan_at, sqlc.narg(scan_at)::timestamptz),
    pickup_checked_at = now(),
    state = CASE WHEN sqlc.arg(step)::text = 'delivered' AND state IN ('pickup_booked', 'on_its_way') THEN 'arrived'
                 WHEN sqlc.arg(step)::text IN ('left_us', 'on_the_road', 'out_for_delivery') AND state = 'pickup_booked' THEN 'on_its_way'
                 ELSE state END,
    updated_at = now()
WHERE id = sqlc.arg(id)::uuid
RETURNING state;

-- name: ReturnPickupsToCheck :many
-- Return pickups on their way with no news since sqlc.arg(before): the hourly safety net asks Shiprocket, 50 at most.
SELECT id, pickup_awb::text AS awb FROM commerce.return_requests
WHERE state IN ('pickup_booked', 'on_its_way') AND pickup_awb IS NOT NULL
  AND coalesce(pickup_checked_at, pickup_booked_at) < sqlc.arg(before)::timestamptz
ORDER BY coalesce(pickup_checked_at, pickup_booked_at)
LIMIT 50;

-- name: MarkReturnPickupChecked :exec
-- A return pickup Shiprocket does not know (booked by hand): checked, so it never holds the others up.
UPDATE commerce.return_requests SET pickup_checked_at = now() WHERE id = sqlc.arg(id)::uuid;
