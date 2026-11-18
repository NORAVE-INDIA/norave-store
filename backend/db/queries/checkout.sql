-- S9a Checkout and payment. Orders are made by the store's login; a status changes only through
-- commerce.transition_order, piece numbers only through catalog.reserve_batch_pieces, stock only through the stock
-- functions. The payment row is the lock that keeps one paid step per payment.

-- name: CheckoutShopper :one
-- The signed in shopper and the email their order is sent to. No row when the session is not live.
SELECT s.customer_id::uuid AS customer_id, c.email::text AS email
FROM commerce.session_shopper(sqlc.arg(token_hash)::bytea) AS s
JOIN commerce.customers c ON c.id = s.customer_id;

-- name: CheckoutLines :many
-- The account's bag with today's price, stock and selling state, plus what an order line keeps: the SKU, the batch a
-- Pre-order piece belongs to and the day it is promised by.
SELECT l.id, l.variant_id, l.quantity,
       coalesce(p.name, '')::text AS name, coalesce(v.sku, '')::text AS sku,
       coalesce(v.size, '')::text AS size, coalesce(v.colour, '')::text AS colour,
       CASE WHEN p.sell_state = 'preorder' AND (b.product_id IS NULL OR NOT coalesce(b.taking, false)) THEN 'batch_closed'
            ELSE coalesce(p.sell_state, 'gone') END::text AS sell_state,
       coalesce(v.price_paise, 0)::bigint AS price_paise, coalesce(v.available, 0)::int AS available,
       b.id AS batch_id, b.number AS batch_number, b.dispatch_by AS batch_dispatch_by,
       coalesce(b.pieces - b.held, 0)::int AS batch_left
FROM commerce.bags g
JOIN commerce.bag_lines l ON l.bag_id = g.id
LEFT JOIN catalog_public.variants_v2 v ON v.id = l.variant_id
LEFT JOIN catalog_public.products_v1 p ON p.id = v.product_id
LEFT JOIN catalog_public.batches_v1 b ON b.product_id = p.id
WHERE g.customer_id = sqlc.arg(customer_id)::uuid AND g.expires_at > now()
ORDER BY l.added_at, l.id;

-- name: OrderByIdempotencyKey :one
-- A second tap of the same Pay finds the order the first one made.
SELECT o.id, o.number, o.status, o.total_paise
FROM commerce.orders o
WHERE o.customer_id = sqlc.arg(customer_id)::uuid AND o.idempotency_key = sqlc.arg(idempotency_key);

-- name: InsertOrder :one
INSERT INTO commerce.orders (
    customer_id, email, subtotal_paise, shipping_paise, total_paise,
    ship_name, ship_phone, ship_line1, ship_line2, ship_landmark, ship_city, ship_state_code, ship_pincode, ship_note,
    gstin, pay_engine, pay_mode, is_test, idempotency_key, hold_expires_at)
VALUES (
    sqlc.arg(customer_id)::uuid, sqlc.arg(email)::text, sqlc.arg(subtotal_paise), 0, sqlc.arg(total_paise),
    sqlc.arg(ship_name), sqlc.arg(ship_phone), sqlc.arg(ship_line1), sqlc.narg(ship_line2), sqlc.narg(ship_landmark),
    sqlc.arg(ship_city), sqlc.arg(ship_state_code), sqlc.arg(ship_pincode), sqlc.narg(ship_note),
    sqlc.narg(gstin), sqlc.arg(pay_engine), sqlc.arg(pay_mode), sqlc.arg(is_test), sqlc.arg(idempotency_key),
    sqlc.arg(hold_expires_at))
RETURNING id, number;

-- name: InsertOrderLine :one
INSERT INTO commerce.order_lines (
    order_id, variant_id, product_name, sku, size, colour, unit_price_paise, quantity, line_total_paise,
    batch_id, dispatch_by)
VALUES (
    sqlc.arg(order_id), sqlc.arg(variant_id), sqlc.arg(product_name), sqlc.arg(sku), sqlc.arg(size),
    sqlc.arg(colour), sqlc.arg(unit_price_paise), sqlc.arg(quantity), sqlc.arg(line_total_paise),
    sqlc.narg(batch_id)::uuid, sqlc.narg(dispatch_by)::date)
RETURNING id;

-- name: ReserveStock :one
-- Holds Ready to ship pieces for 15 minutes while the shopper pays.
SELECT catalog.reserve_stock(sqlc.arg(order_id)::uuid, sqlc.arg(variant_id)::uuid, sqlc.arg(quantity)::int,
                             sqlc.arg(session_key)::text, 15)::uuid AS reservation_id;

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

-- name: RemoveBoughtFromBag :exec
-- Once paid, the pieces bought leave the shopper's bag. Anything added since stays.
DELETE FROM commerce.bag_lines l
USING commerce.bags g
WHERE l.bag_id = g.id AND g.customer_id = sqlc.arg(customer_id)::uuid
  AND l.variant_id IN (SELECT ol.variant_id FROM commerce.order_lines ol WHERE ol.order_id = sqlc.arg(order_id));

-- name: InsertRefund :one
-- One live refund per payment: a second ask finds none made and reads the first.
INSERT INTO commerce.refunds (order_id, payment_id, amount_paise, reason, actor)
VALUES (sqlc.arg(order_id), sqlc.arg(payment_id), sqlc.arg(amount_paise), sqlc.arg(reason), sqlc.arg(actor))
ON CONFLICT (payment_id) WHERE status IN ('pending', 'processed') DO NOTHING
RETURNING id;

-- name: LiveRefundForPayment :one
SELECT id, status, provider_refund_id, amount_paise FROM commerce.refunds
WHERE payment_id = sqlc.arg(payment_id) AND status IN ('pending', 'processed');

-- name: SetRefund :exec
UPDATE commerce.refunds
SET status = sqlc.arg(status), provider_refund_id = coalesce(sqlc.narg(provider_refund_id), provider_refund_id)
WHERE id = sqlc.arg(id);

-- name: SetRefundByProvider :one
-- A refund webhook: Razorpay names its own refund id.
UPDATE commerce.refunds SET status = sqlc.arg(status)
WHERE provider_refund_id = sqlc.arg(provider_refund_id) AND status <> sqlc.arg(status)
RETURNING id, order_id;

-- name: CapturedPaymentForOrder :one
SELECT id, engine, mode, provider_payment_id, amount_paise FROM commerce.payments
WHERE order_id = sqlc.arg(order_id) AND status = 'captured'
ORDER BY captured_at DESC
LIMIT 1;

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
