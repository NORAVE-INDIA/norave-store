-- Return or exchange (Phase 5b1): the shopper's request on a delivered order, its pieces and photos.

-- name: ReturnableLines :many
-- The pieces of one order, and whether each is already in a request that was not refused or called off: a piece
-- is returned or exchanged once.
SELECT ol.id, ol.variant_id, ol.quantity, ol.size,
       commerce.line_went_back(ol.id)::boolean AS in_return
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
-- Once settled (5b5): why a piece was sent back, the exchange order's number and the refund's step.
SELECT rr.id, rr.number, rr.state, rr.refuse_reason, rr.asked_at, rr.closed_at, rr.pickup_courier, rr.pickup_awb, rr.pickup_on,
       (SELECT count(*) FROM commerce.return_photos p WHERE p.request_id = rr.id)::integer AS photos,
       rr.send_back_reason, coalesce(xo.number, '')::text AS exchange_number,
       coalesce((SELECT f.status FROM commerce.refunds f WHERE f.return_id = rr.id ORDER BY f.created_at DESC LIMIT 1), '')::text AS refund
FROM commerce.return_requests rr
LEFT JOIN commerce.orders xo ON xo.id = rr.exchange_order_id
WHERE rr.order_id = sqlc.arg(order_id)::uuid
ORDER BY rr.asked_at DESC;

-- name: OrderReturnLines :many
SELECT rl.request_id, ol.product_name, ol.size, rl.quantity, rl.reason, rl.new_size, rl.outcome, rl.refund_paise
FROM commerce.return_lines rl
JOIN commerce.return_requests rr ON rr.id = rl.request_id
JOIN commerce.order_lines ol ON ol.id = rl.order_line_id
WHERE rr.order_id = sqlc.arg(order_id)::uuid
ORDER BY rl.id;

-- name: ReturnForMail :one
-- The newest request of an order, for its email.
SELECT number FROM commerce.return_requests WHERE order_id = sqlc.arg(order_id)::uuid ORDER BY asked_at DESC LIMIT 1;

-- name: ReturnWindowOpen :one
-- Whether the order takes a request now: delivered, and before the eighth day after delivery begins, IST. An
-- exchange order (5b5) takes none: its piece was exchanged once already, and nothing was paid for it.
SELECT EXISTS (SELECT 1 FROM commerce.orders o
                WHERE o.id = sqlc.arg(order_id)::uuid AND o.status = 'delivered' AND o.delivered_at IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM commerce.return_requests x WHERE x.exchange_order_id = o.id)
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

-- name: LockReturnToSettle :one
-- The request Mission Control settles (5b5), locked for the save, with its order's number.
SELECT rr.id, rr.state, rr.exchange_order_id, rr.closed_at, o.number AS order_number
FROM commerce.return_requests rr
JOIN commerce.orders o ON o.id = rr.order_id
WHERE rr.order_id = sqlc.arg(order_id)::uuid AND rr.number = sqlc.arg(number)::text
FOR UPDATE OF rr;

-- name: ReturnLinesToSettle :many
-- Each piece of a request with what was bought: its price, its code's saving and how many, and the size asked for.
SELECT rl.id, rl.order_line_id, rl.quantity, rl.reason, rl.new_variant_id, rl.new_size, rl.hold_id, rl.outcome, rl.refund_paise,
       ol.variant_id, ol.product_name, ol.sku, ol.size, ol.colour, ol.image_key, ol.unit_price_paise, ol.quantity AS bought,
       ol.line_total_paise, ol.discount_paise,
       coalesce(nv.sku, '')::text AS new_sku
FROM commerce.return_lines rl
JOIN commerce.order_lines ol ON ol.id = rl.order_line_id
LEFT JOIN catalog_public.variants_v1 nv ON nv.id = rl.new_variant_id
WHERE rl.request_id = sqlc.arg(request_id)::uuid
ORDER BY rl.id;

-- name: RefundedBefore :one
-- What earlier settled requests already refunded of one order line (the refund of the last pieces takes what is left).
SELECT coalesce(sum(rl.refund_paise), 0)::bigint AS paise, coalesce(sum(rl.quantity) FILTER (WHERE rl.outcome = 'refund'), 0)::integer AS pieces
FROM commerce.return_lines rl
WHERE rl.order_line_id = sqlc.arg(order_line_id)::uuid AND rl.request_id <> sqlc.arg(request_id)::uuid;

-- name: SetReturnLineOutcome :exec
UPDATE commerce.return_lines SET outcome = sqlc.arg(outcome)::text, refund_paise = sqlc.arg(refund_paise)::bigint
WHERE id = sqlc.arg(id)::uuid;

-- name: SettleReturn :exec
UPDATE commerce.return_requests
SET state = sqlc.arg(state)::text, settled_by = sqlc.arg(actor)::text, send_back_reason = sqlc.arg(send_back_reason)::text,
    closed_at = now(), updated_at = now()
WHERE id = sqlc.arg(id)::uuid AND state = 'arrived';

-- name: InsertExchangeOrder :one
-- The exchange order (5b5), under the id its sizes are held for: the first order's shopper and address, nothing to pay
-- (the returned piece paid for it), so its saving is the whole of its pieces. A gift's exchange goes to the same person,
-- so it is a gift too (U7): no prices in its box. The note stays with the first order, whose card already went.
INSERT INTO commerce.orders (id, customer_id, email, subtotal_paise, shipping_paise, discount_paise, total_paise,
    ship_name, ship_phone, ship_line1, ship_line2, ship_landmark, ship_city, ship_state_code, ship_pincode, ship_note,
    gstin, is_test, gift)
SELECT sqlc.arg(id)::uuid, o.customer_id, o.email, sqlc.arg(subtotal_paise)::bigint, 0, sqlc.arg(subtotal_paise)::bigint, 0,
       o.ship_name, o.ship_phone, o.ship_line1, o.ship_line2, o.ship_landmark, o.ship_city, o.ship_state_code, o.ship_pincode, o.ship_note,
       o.gstin, o.is_test, o.gift
FROM commerce.orders o WHERE o.id = sqlc.arg(first_order_id)::uuid
RETURNING number;

-- name: InsertExchangeLine :exec
INSERT INTO commerce.order_lines (order_id, variant_id, reservation_id, product_name, sku, size, colour, image_key,
    unit_price_paise, quantity, line_total_paise, discount_paise, sent_back)
VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(variant_id)::uuid, sqlc.narg(reservation_id)::uuid, sqlc.arg(product_name)::text,
    sqlc.arg(sku)::text, sqlc.arg(size)::text, sqlc.arg(colour)::text, sqlc.narg(image_key)::text, sqlc.arg(unit_price_paise)::bigint,
    sqlc.arg(quantity)::integer, sqlc.arg(line_total_paise)::bigint, sqlc.arg(discount_paise)::bigint, sqlc.arg(sent_back)::boolean);

-- name: PayExchangeOrder :one
-- Nothing to pay: the store moves it to paid at once, which takes the held sizes out of stock.
SELECT commerce.transition_order(sqlc.arg(order_id)::uuid, 'paid', 'store', sqlc.arg(note)::text)::integer AS version;

-- name: ReleaseSettledHold :one
-- A held size not sent (the piece was refunded or sent back instead) goes back on sale.
SELECT commerce.release_settled_hold(sqlc.arg(line_id)::uuid)::boolean AS released;

-- name: LockPayment :one
SELECT amount_paise FROM commerce.payments WHERE id = sqlc.arg(id)::uuid FOR UPDATE;

-- name: RefundedOfPayment :one
-- Everything refunded or on its way back on one payment: a new refund never takes it past what was paid.
SELECT coalesce(sum(amount_paise), 0)::bigint AS paise FROM commerce.refunds
WHERE payment_id = sqlc.arg(payment_id)::uuid AND status IN ('pending', 'processed');

-- name: InsertReturnRefund :one
INSERT INTO commerce.refunds (order_id, payment_id, amount_paise, reason, actor, return_id)
VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(payment_id)::uuid, sqlc.arg(amount_paise)::bigint, sqlc.arg(reason)::text,
    sqlc.arg(actor)::text, sqlc.arg(return_id)::uuid)
RETURNING id;

-- name: ReturnRefund :one
-- A settled request's refund, to finish one that did not reach the engine.
SELECT f.id, f.status, f.provider_refund_id, f.amount_paise, p.id AS payment_id, p.engine, p.mode,
       coalesce(p.provider_payment_id, '')::text AS provider_payment_id
FROM commerce.refunds f JOIN commerce.payments p ON p.id = f.payment_id
WHERE f.return_id = sqlc.arg(return_id)::uuid AND f.status IN ('pending', 'processed');

-- name: ExchangeOrderID :one
-- The id the exchange order takes: the one its sizes are held under, or a new one when no piece changed size.
UPDATE commerce.return_requests SET exchange_order_id = coalesce(exchange_order_id, uuidv7())
WHERE id = sqlc.arg(id)::uuid
RETURNING exchange_order_id::uuid;

-- name: OrderNumberOf :one
SELECT number FROM commerce.orders WHERE id = sqlc.arg(id)::uuid;

-- name: IsExchangeOrder :one
-- An exchange order (5b5) was paid by the returned piece: the shopper cannot ask to cancel it for a refund.
SELECT EXISTS (SELECT 1 FROM commerce.return_requests WHERE exchange_order_id = sqlc.arg(order_id)::uuid)::boolean AS exchange;
