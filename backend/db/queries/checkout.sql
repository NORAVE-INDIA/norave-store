-- S9a Checkout and payment. Orders are made by the store's login; a status changes only through
-- commerce.transition_order, piece numbers only through catalog.reserve_batch_pieces, stock only through the stock
-- functions. The payment row is the lock that keeps one paid step per payment.

-- name: CheckoutShopper :one
-- The signed in shopper, the email their order is sent to and their name (a review needs one, onboarding O1). No
-- row when the session is not live.
SELECT s.customer_id::uuid AS customer_id, c.email::text AS email, coalesce(c.full_name, '')::text AS full_name
FROM commerce.session_shopper(sqlc.arg(token_hash)::bytea) AS s
JOIN commerce.customers c ON c.id = s.customer_id;

-- name: CheckoutLines :many
-- The account's bag with today's price, stock and selling state, plus what an order line keeps: the SKU, the batch a
-- Pre-order piece belongs to and the day it is promised by. The product's link and first picture show the piece on
-- the checkout page, as in the bag.
SELECT l.id, l.variant_id, l.quantity, coalesce(p.id::text, '')::text AS product_id,
       coalesce(p.slug, '')::text AS slug, coalesce(p.name, '')::text AS name, coalesce(v.sku, '')::text AS sku,
       coalesce(v.size, '')::text AS size, coalesce(v.colour, '')::text AS colour,
       CASE WHEN p.sell_state = 'preorder' AND (b.product_id IS NULL OR NOT coalesce(b.taking, false)) THEN 'batch_closed'
            ELSE coalesce(p.sell_state, 'gone') END::text AS sell_state,
       coalesce(v.price_paise, 0)::bigint AS price_paise, coalesce(v.available, 0)::int AS available,
       b.id AS batch_id, b.number AS batch_number, b.dispatch_by AS batch_dispatch_by,
       coalesce(b.pieces - b.held, 0)::int AS batch_left,
       img.alt_text AS image_alt, img.width AS image_width, img.height AS image_height, img.variants AS image_variants
FROM commerce.bags g
JOIN commerce.bag_lines l ON l.bag_id = g.id
LEFT JOIN catalog_public.variants_v3 v ON v.id = l.variant_id
LEFT JOIN catalog_public.products_v1 p ON p.id = v.product_id
LEFT JOIN catalog_public.batches_v1 b ON b.product_id = p.id
LEFT JOIN LATERAL (
    SELECT i.alt_text, i.width, i.height, i.variants
    FROM catalog_public.product_images_v1 i
    WHERE i.product_id = p.id
    ORDER BY i.position
    LIMIT 1
) img ON true
WHERE g.customer_id = sqlc.arg(customer_id)::uuid AND g.expires_at > now()
ORDER BY l.added_at, l.id;

-- name: OrderByIdempotencyKey :one
-- A second tap of the same Pay finds the order the first one made, with when its held stock runs out.
SELECT o.id, o.number, o.status, o.total_paise, o.hold_expires_at,
       coalesce(o.pay_engine, '')::text AS pay_engine, coalesce(o.pay_mode, '')::text AS pay_mode,
       -- The address copy and the gift choice as one line, so a second tap for another address or another gift choice
       -- is told apart (shipToKey in Go).
       concat_ws('|', coalesce(o.ship_name, ''), coalesce(o.ship_phone, ''), coalesce(o.ship_line1, ''), coalesce(o.ship_line2, ''),
                 coalesce(o.ship_landmark, ''), coalesce(o.ship_city, ''), coalesce(o.ship_state_code, ''),
                 coalesce(o.ship_pincode, ''), coalesce(o.ship_note, ''), coalesce(o.gstin, ''), o.gift::text, o.gift_note)::text AS ship_to
FROM commerce.orders o
WHERE o.customer_id = sqlc.arg(customer_id)::uuid AND o.idempotency_key = sqlc.arg(idempotency_key);

-- name: InsertOrder :one
INSERT INTO commerce.orders (
    customer_id, email, subtotal_paise, shipping_paise, discount_paise, total_paise, code_id, code,
    ship_name, ship_phone, ship_line1, ship_line2, ship_landmark, ship_city, ship_state_code, ship_pincode, ship_note,
    gstin, pay_engine, pay_mode, is_test, idempotency_key, hold_expires_at, gift, gift_note)
VALUES (
    sqlc.arg(customer_id)::uuid, sqlc.arg(email)::text, sqlc.arg(subtotal_paise), 0, sqlc.arg(discount_paise), sqlc.arg(total_paise),
    sqlc.narg(code_id)::uuid, sqlc.narg(code)::text,
    sqlc.arg(ship_name), sqlc.arg(ship_phone), sqlc.arg(ship_line1), sqlc.narg(ship_line2), sqlc.narg(ship_landmark),
    sqlc.arg(ship_city), sqlc.arg(ship_state_code), sqlc.arg(ship_pincode), sqlc.narg(ship_note),
    sqlc.narg(gstin), sqlc.arg(pay_engine), sqlc.arg(pay_mode), sqlc.arg(is_test), sqlc.arg(idempotency_key),
    sqlc.arg(hold_expires_at), sqlc.arg(gift)::boolean, sqlc.arg(gift_note)::text)
RETURNING id, number;

-- name: InsertOrderLine :one
INSERT INTO commerce.order_lines (
    order_id, variant_id, product_name, sku, size, colour, unit_price_paise, quantity, line_total_paise, discount_paise,
    batch_id, dispatch_by)
VALUES (
    sqlc.arg(order_id), sqlc.arg(variant_id), sqlc.arg(product_name), sqlc.arg(sku), sqlc.arg(size),
    sqlc.arg(colour), sqlc.arg(unit_price_paise), sqlc.arg(quantity), sqlc.arg(line_total_paise), sqlc.arg(discount_paise),
    sqlc.narg(batch_id)::uuid, sqlc.narg(dispatch_by)::date)
RETURNING id;

-- name: ReserveStock :one
-- Holds Ready to ship pieces while the shopper pays, for checkout.HoldFor (the same hold the order carries).
SELECT catalog.reserve_stock(sqlc.arg(order_id)::uuid, sqlc.arg(variant_id)::uuid, sqlc.arg(quantity)::int,
                             sqlc.arg(session_key)::text, sqlc.arg(hold_minutes)::int)::uuid AS reservation_id;

-- name: SetLineReservation :exec
UPDATE commerce.order_lines SET reservation_id = sqlc.arg(reservation_id)::uuid WHERE id = sqlc.arg(id);

-- name: InsertPayment :one
INSERT INTO commerce.payments (order_id, engine, mode, provider_order_id, amount_paise)
VALUES (sqlc.arg(order_id), sqlc.arg(engine), sqlc.arg(mode), sqlc.arg(provider_order_id), sqlc.arg(amount_paise))
RETURNING id;

-- name: OpenPaymentForOrder :one
-- The newest payment of an order that is still waiting, for a second tap of Pay.
SELECT p.id, p.provider_order_id, p.engine, p.mode, p.amount_paise
FROM commerce.payments p
WHERE p.order_id = sqlc.arg(order_id) AND p.status = 'created'
ORDER BY p.created_at DESC
LIMIT 1;

-- name: LockPaymentByProviderOrder :one
-- The payment and its order, locked, so the window's return and a webhook arriving together take turns.
SELECT p.id, p.order_id, p.engine, p.mode, p.status, p.amount_paise, p.provider_payment_id,
       o.number, o.status AS order_status, o.total_paise, o.customer_id, o.email::text AS email
FROM commerce.payments p
JOIN commerce.orders o ON o.id = p.order_id
WHERE p.provider_order_id = sqlc.arg(provider_order_id)
FOR UPDATE OF p;

-- name: MarkPaymentCaptured :exec
UPDATE commerce.payments
SET status = 'captured', provider_payment_id = sqlc.arg(provider_payment_id), method = sqlc.narg(method),
    failure_reason = NULL, captured_at = now()
WHERE id = sqlc.arg(id);

-- name: MarkPaymentFailed :exec
-- A failed try leaves the order waiting, so the shopper can pay again.
UPDATE commerce.payments
SET status = 'failed', provider_payment_id = coalesce(sqlc.narg(provider_payment_id), provider_payment_id),
    failure_reason = sqlc.narg(failure_reason)
WHERE id = sqlc.arg(id) AND status = 'created';

-- name: TransitionOrder :one
SELECT commerce.transition_order(sqlc.arg(order_id)::uuid, sqlc.arg(to_status)::text, 'store', sqlc.narg(note)::text)::int AS version;

-- name: PaidStepLines :many
-- The lines the paid step gives piece numbers to.
SELECT id, variant_id, quantity, batch_id FROM commerce.order_lines
WHERE order_id = sqlc.arg(order_id) AND batch_id IS NOT NULL
ORDER BY variant_id;

-- name: ReserveBatchPieces :one
SELECT catalog.reserve_batch_pieces(sqlc.arg(order_id)::uuid, sqlc.arg(batch_id)::uuid, sqlc.arg(variant_id)::uuid,
                                    sqlc.arg(quantity)::int)::int[] AS piece_nos;

-- name: SetLinePieces :exec
UPDATE commerce.order_lines SET piece_nos = sqlc.arg(piece_nos)::int[] WHERE id = sqlc.arg(id);

-- name: LowerBoughtInBag :exec
-- Once paid, as many pieces as were bought leave the shopper's bag: a line holding more (added while paying) keeps
-- the rest. Lines with options are never the ones bought.
UPDATE commerce.bag_lines l
SET quantity = l.quantity - ol.quantity, updated_at = now()
FROM commerce.bags g, commerce.order_lines ol
WHERE l.bag_id = g.id AND g.customer_id = sqlc.arg(customer_id)::uuid AND l.options = '{}'::jsonb
  AND ol.order_id = sqlc.arg(order_id) AND ol.variant_id = l.variant_id AND l.quantity > ol.quantity;

-- name: RemoveBoughtFromBag :exec
DELETE FROM commerce.bag_lines l
USING commerce.bags g, commerce.order_lines ol
WHERE l.bag_id = g.id AND g.customer_id = sqlc.arg(customer_id)::uuid AND l.options = '{}'::jsonb
  AND ol.order_id = sqlc.arg(order_id) AND ol.variant_id = l.variant_id AND l.quantity <= ol.quantity;

-- name: InsertRefund :one
-- One live refund per payment: a second ask finds none made and reads the first.
INSERT INTO commerce.refunds (order_id, payment_id, amount_paise, reason, actor)
VALUES (sqlc.arg(order_id), sqlc.arg(payment_id), sqlc.arg(amount_paise), sqlc.arg(reason), sqlc.arg(actor))
ON CONFLICT (payment_id) WHERE return_id IS NULL AND status IN ('pending', 'processed') DO NOTHING
RETURNING id;

-- name: LiveRefundForPayment :one
SELECT id, status, provider_refund_id, amount_paise FROM commerce.refunds
WHERE payment_id = sqlc.arg(payment_id) AND return_id IS NULL AND status IN ('pending', 'processed');

-- name: SetRefund :exec
-- A refund Razorpay already confirmed (its webhook can arrive first) is never taken back to pending.
UPDATE commerce.refunds
SET status = CASE WHEN status = 'processed' THEN status ELSE sqlc.arg(status) END,
    provider_refund_id = coalesce(provider_refund_id, sqlc.narg(provider_refund_id))
WHERE id = sqlc.arg(id);

-- name: SetRefundByProvider :many
-- A refund webhook: found by Razorpay's refund id, or, when it arrives before that id was saved, by its payment's
-- refund still waiting without one. A processed refund is never taken back.
UPDATE commerce.refunds f
SET status = CASE WHEN f.status = 'processed' THEN f.status ELSE sqlc.arg(status) END,
    provider_refund_id = coalesce(f.provider_refund_id, sqlc.arg(provider_refund_id))
WHERE f.provider_refund_id = sqlc.arg(provider_refund_id)
   OR (f.provider_refund_id IS NULL AND f.status = 'pending'
       AND f.payment_id IN (SELECT p.id FROM commerce.payments p WHERE p.provider_payment_id = sqlc.arg(provider_payment_id)))
RETURNING f.order_id;

-- name: StuckRefunds :many
-- Refunds written but never sent (the engine was down, or the keys were of the other kind): sent again by the sweep.
SELECT f.id, f.order_id, f.payment_id, f.amount_paise, f.reason, f.actor,
       p.engine, p.mode, coalesce(p.provider_payment_id, '')::text AS provider_payment_id
FROM commerce.refunds f
JOIN commerce.payments p ON p.id = f.payment_id
WHERE f.status = 'pending' AND f.provider_refund_id IS NULL AND f.updated_at < sqlc.arg(before)
ORDER BY f.updated_at
LIMIT 20;

-- name: CapturedPaymentForOrder :one
-- The payment that paid the order: one not refunded yet comes first, then the earliest taken. An extra payment
-- refunded on its own is never mistaken for it.
SELECT p.id, p.engine, p.mode, p.provider_payment_id, p.amount_paise FROM commerce.payments p
WHERE p.order_id = sqlc.arg(order_id) AND p.status = 'captured'
ORDER BY EXISTS (SELECT 1 FROM commerce.refunds f WHERE f.payment_id = p.id AND f.return_id IS NULL AND f.status IN ('pending', 'processed')),
         p.captured_at
LIMIT 1;

-- name: PaymentPayable :one
-- Whether a payment may be taken: its order still waits and the amount is the order's. Read before capturing an
-- authorised payment, so money is never taken for an order that cannot be filled.
SELECT p.status, p.amount_paise, o.status AS order_status, o.total_paise
FROM commerce.payments p
JOIN commerce.orders o ON o.id = p.order_id
WHERE p.provider_order_id = sqlc.arg(provider_order_id);

-- name: SetPaymentAmount :exec
-- What was really taken, when it differs from what was asked, so a refund returns exactly that.
UPDATE commerce.payments SET amount_paise = sqlc.arg(amount_paise) WHERE id = sqlc.arg(id);

-- name: ClaimStuckRefund :one
-- One sender at a time: a refund is sent again only by whoever claims it, and not again for two minutes.
UPDATE commerce.refunds SET updated_at = now()
WHERE id = sqlc.arg(id) AND status = 'pending' AND provider_refund_id IS NULL AND updated_at < sqlc.arg(before)
RETURNING id;

-- name: OrderForRefund :one
SELECT id, number, status, total_paise, customer_id, email::text AS email, is_test FROM commerce.orders
WHERE id = sqlc.arg(id);

-- name: RecordPaymentEvent :one
-- Every provider event once: no row back means it was seen before and is ignored.
INSERT INTO commerce.payment_events (engine, event_id, kind)
VALUES (sqlc.arg(engine), sqlc.arg(event_id), sqlc.arg(kind))
ON CONFLICT ON CONSTRAINT payment_events_once DO NOTHING
RETURNING id;

-- name: StaleOrders :many
-- Orders still waiting for payment well after their hold ran out, with no payment taken: let them go.
SELECT o.id FROM commerce.orders o
WHERE o.status = 'pending_payment' AND o.hold_expires_at < sqlc.arg(before)
  AND NOT EXISTS (SELECT 1 FROM commerce.payments p WHERE p.order_id = o.id AND p.status = 'captured')
ORDER BY o.hold_expires_at
LIMIT 50;

-- name: PaymentEventSeen :one
SELECT count(*)::int FROM commerce.payment_events WHERE engine = sqlc.arg(engine) AND event_id = sqlc.arg(event_id);

-- name: LockOrderStep :exec
-- One money step per order at a time (paid, cancel, refund), so two payments or a payment and the unpaid sweep
-- never act on the same order together. Held until the transaction ends. The status is read again after it.
SELECT pg_advisory_xact_lock(hashtextextended('order-step:' || sqlc.arg(order_id)::uuid::text, 0));

-- name: OrderNow :one
-- The order as it is now, read after LockOrderStep.
SELECT o.status, coalesce(o.pay_engine, '')::text AS pay_engine, coalesce(o.pay_mode, '')::text AS pay_mode, o.is_test,
       EXISTS (SELECT 1 FROM commerce.payments p WHERE p.order_id = o.id AND p.status = 'captured') AS has_capture
FROM commerce.orders o
WHERE o.id = sqlc.arg(id);

-- name: OpenOrderHolds :many
-- Checkouts of one shopper still holding pieces, the first to run out first, so one account cannot hold the whole
-- stock and a new Pay can let the oldest go.
SELECT id, hold_expires_at FROM commerce.orders
WHERE customer_id = sqlc.arg(customer_id)::uuid AND status = 'pending_payment' AND hold_expires_at > now()
ORDER BY hold_expires_at, id;

-- name: IssueVoucher :one
-- The order's receipt or refund voucher number (13c-4); empty for a test order, or a refund with no receipt.
SELECT coalesce(commerce.issue_voucher(sqlc.arg(order_id)::uuid, sqlc.arg(kind)::text, sqlc.arg(amount_paise)::bigint), '')::text AS number;

-- name: OrderHadRefund :one
-- Whether the order had a refund before this one (a refund that failed and is sent again): its email went with the first.
SELECT EXISTS (SELECT 1 FROM commerce.refunds WHERE order_id = sqlc.arg(order_id) AND id <> sqlc.arg(refund_id))::bool AS had;
