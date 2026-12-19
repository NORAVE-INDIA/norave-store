-- S9a-2 The shopper's own orders: Your orders, the order page and Track your order. Only orders money was taken
-- for are shown; a checkout left unpaid is no order to the shopper.

-- name: ShopperOrders :many
-- Your orders (S10a1-2): each order with what Your orders shows on it, newest first.
SELECT o.number, o.status, o.total_paise, o.is_test, coalesce(o.paid_at, o.created_at)::timestamptz AS placed_at,
       o.discount_paise, coalesce(o.code, '')::text AS code,
       coalesce((SELECT fo.number FROM commerce.return_requests x JOIN commerce.orders fo ON fo.id = x.order_id
                 WHERE x.exchange_order_id = o.id), '')::text AS exchange_of,
       coalesce((SELECT sum(l.quantity) FROM commerce.order_lines l WHERE l.order_id = o.id), 0)::int AS pieces,
       coalesce((SELECT r.status FROM commerce.refunds r WHERE r.order_id = o.id AND r.return_id IS NULL ORDER BY r.created_at DESC LIMIT 1), '')::text AS refund,
       o.shipped_at, o.delivered_at, o.cancelled_at, coalesce(o.awb, '')::text AS awb,
       coalesce((SELECT v.number FROM content_public.order_invoices_v1 v WHERE v.order_number = o.number), '')::text AS invoice_number,
       (SELECT p.expected_by FROM commerce.parcels p WHERE p.order_id = o.id AND lower(p.awb) = lower(o.awb)) AS expected_by,
       (SELECT c.requested_at FROM commerce.cancel_requests c WHERE c.order_id = o.id AND c.state = 'open') AS cancel_requested_at
FROM commerce.orders o
WHERE o.customer_id = sqlc.arg(customer_id)::uuid
  AND (o.paid_at IS NOT NULL OR EXISTS (SELECT 1 FROM commerce.payments p WHERE p.order_id = o.id AND p.status = 'captured'))
ORDER BY o.created_at DESC
LIMIT 50;

-- name: ShopperOrderPieces :many
-- The pieces of the shopper's latest 50 orders, each with its main photo, for Your orders. Same orders as ShopperOrders.
SELECT o.number, l.product_name, l.size, l.colour, l.quantity,
       img.alt_text AS image_alt, img.width AS image_width, img.height AS image_height, img.variants AS image_variants
FROM commerce.orders o
JOIN commerce.order_lines l ON l.order_id = o.id
LEFT JOIN catalog_public.variants_v3 v ON v.id = l.variant_id
LEFT JOIN LATERAL (
    SELECT i.alt_text, i.width, i.height, i.variants
    FROM catalog_public.product_images_v1 i
    WHERE i.product_id = v.product_id
    ORDER BY i.position
    LIMIT 1
) img ON true
WHERE o.id IN (
    SELECT o2.id FROM commerce.orders o2
    WHERE o2.customer_id = sqlc.arg(customer_id)::uuid
      AND (o2.paid_at IS NOT NULL OR EXISTS (SELECT 1 FROM commerce.payments p WHERE p.order_id = o2.id AND p.status = 'captured'))
    ORDER BY o2.created_at DESC
    LIMIT 50)
ORDER BY o.created_at DESC, l.id;

-- name: OrderForShopper :one
-- One order by number, for its owner (customer_id) or for Track your order (the email it was placed with).
SELECT o.id, o.number, o.status, o.subtotal_paise, o.shipping_paise, o.total_paise, o.is_test,
       o.discount_paise, coalesce(o.code, '')::text AS code, o.gift, o.gift_note,
       coalesce((SELECT fo.number FROM commerce.return_requests x JOIN commerce.orders fo ON fo.id = x.order_id
                 WHERE x.exchange_order_id = o.id), '')::text AS exchange_of,
       coalesce(o.paid_at, o.created_at)::timestamptz AS placed_at,
       coalesce(o.ship_name, '')::text AS ship_name, coalesce(o.ship_line1, '')::text AS ship_line1,
       coalesce(o.ship_line2, '')::text AS ship_line2, coalesce(o.ship_landmark, '')::text AS ship_landmark,
       coalesce(o.ship_city, '')::text AS ship_city, coalesce(o.ship_state_code, '')::text AS ship_state_code,
       coalesce(o.ship_pincode, '')::text AS ship_pincode, 
       coalesce(o.awb, '')::text AS awb, o.shipped_at, o.delivered_at, o.cancelled_at,
       coalesce((SELECT r.status FROM commerce.refunds r WHERE r.order_id = o.id AND r.return_id IS NULL ORDER BY r.created_at DESC LIMIT 1), '')::text AS refund,
       coalesce((SELECT v.number FROM content_public.order_invoices_v1 v WHERE v.order_number = o.number), '')::text AS invoice_number,
       coalesce(rv.number, '')::text AS receipt_number, rv.issued_on AS receipt_on, coalesce(rv.amount_paise, 0)::bigint AS receipt_paise,
       coalesce(fv.number, '')::text AS refund_voucher_number, fv.issued_on AS refund_voucher_on,
       coalesce(fv.amount_paise, 0)::bigint AS refund_voucher_paise,
       (SELECT c.requested_at FROM commerce.cancel_requests c WHERE c.order_id = o.id AND c.state = 'open') AS cancel_requested_at,
       coalesce((SELECT p.method FROM commerce.payments p WHERE p.order_id = o.id AND p.status = 'captured' ORDER BY p.captured_at LIMIT 1), '')::text AS pay_method
FROM commerce.orders o
LEFT JOIN commerce.vouchers rv ON rv.order_id = o.id AND rv.kind = 'receipt'
LEFT JOIN commerce.vouchers fv ON fv.order_id = o.id AND fv.kind = 'refund'
WHERE o.number = sqlc.arg(number)::text
  AND (o.customer_id = sqlc.narg(customer_id)::uuid OR lower(o.email::text) = lower(sqlc.narg(email)::text))
  AND (o.paid_at IS NOT NULL OR EXISTS (SELECT 1 FROM commerce.payments p WHERE p.order_id = o.id AND p.status = 'captured'));

-- name: OrderLinesForShopper :many
-- An order's lines with the piece's photo today and whether Buy again can add it to the bag now.
SELECT l.product_name, l.size, l.colour, l.quantity, l.unit_price_paise, l.line_total_paise, l.discount_paise,
       (l.batch_id IS NOT NULL)::boolean AS preorder, coalesce(b.number, 0)::int AS batch_number,
       l.dispatch_by, coalesce(l.piece_nos, '{}')::int[] AS piece_nos,
       l.variant_id, coalesce(p.slug, '')::text AS slug,
       (v.id IS NOT NULL AND coalesce(v.price_paise, 0) > 0 AND (
            (p.sell_state = 'preorder' AND coalesce(nb.taking, false))
         OR (p.sell_state = 'ready' AND coalesce(v.available, 0) > 0)
       ))::boolean AS buyable,
       img.alt_text AS image_alt, img.width AS image_width, img.height AS image_height, img.variants AS image_variants
FROM commerce.order_lines l
LEFT JOIN catalog_public.batches_v1 b ON b.id = l.batch_id
LEFT JOIN catalog_public.variants_v3 v ON v.id = l.variant_id
LEFT JOIN catalog_public.products_v1 p ON p.id = v.product_id
LEFT JOIN catalog_public.batches_v1 nb ON nb.product_id = p.id
LEFT JOIN LATERAL (
    SELECT i.alt_text, i.width, i.height, i.variants
    FROM catalog_public.product_images_v1 i
    WHERE i.product_id = p.id
    ORDER BY i.position
    LIMIT 1
) img ON true
WHERE l.order_id = sqlc.arg(order_id)::uuid
ORDER BY l.id;

-- name: ShopperOrderID :one
-- The id and state of one of the shopper's own paid orders, for Cancel order.
SELECT o.id, o.status FROM commerce.orders o
WHERE o.number = sqlc.arg(number)::text AND o.customer_id = sqlc.arg(customer_id)::uuid
  AND (o.paid_at IS NOT NULL OR EXISTS (SELECT 1 FROM commerce.payments p WHERE p.order_id = o.id AND p.status = 'captured'));

-- name: OrderMailHead :one
-- Where an order's email goes: the email it was placed with.
SELECT o.number, o.email::text AS email FROM commerce.orders o WHERE o.id = sqlc.arg(id)::uuid;

-- name: InsertOrderEmail :exec
-- How one order email went: sent, failed, or not sent because email is not set up.
INSERT INTO commerce.order_emails (order_id, kind, status) VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(kind)::text, sqlc.arg(status)::text);

-- name: FailedOrderEmails :many
-- Dispatch, address and new date emails to send again from the hourly clean up (S10a1-1, 13b-2b): the latest try for the order and kind failed, it
-- has failed fewer than 3 times, the last try is older than sqlc.arg(before), it is from the last 3 days, and the order
-- is still at that step. Each try writes a row, so an email is tried at most 3 times and then left for a person.
SELECT e.order_id::text AS order_id, e.kind
FROM (SELECT DISTINCT ON (order_id, kind) order_id, kind, status, at
      FROM commerce.order_emails
      -- The ticket emails (S10a1-3), the acknowledgement the E-Commerce Rules ask for among them, are tried again at any step.
      WHERE kind IN ('shipped', 'delivered', 'tracking', 'address', 'new_date', 'ticket_opened', 'ticket_reply', 'ticket_closed') AND at > now() - interval '3 days'
      ORDER BY order_id, kind, at DESC) e
JOIN commerce.orders o ON o.id = e.order_id
WHERE e.status = 'failed' AND e.at < sqlc.arg(before)::timestamptz
  AND o.status = CASE e.kind WHEN 'delivered' THEN 'delivered' WHEN 'address' THEN 'paid' WHEN 'new_date' THEN 'paid'
                            WHEN 'ticket_opened' THEN o.status WHEN 'ticket_reply' THEN o.status WHEN 'ticket_closed' THEN o.status
                            ELSE 'shipped' END
  -- Only failures since the order last changed count, so a second address or tracking change gets its own 3 tries;
  -- 9 failures in all is the ceiling, so an order that keeps changing is never tried on and on.
  AND (SELECT count(*) FILTER (WHERE f.at >= o.updated_at) < 3 AND count(*) < 9
       FROM commerce.order_emails f WHERE f.order_id = e.order_id AND f.kind = e.kind AND f.status = 'failed')
ORDER BY e.at
LIMIT 20;

-- name: ShopperInvoice :one
-- The tax invoice of one of the shopper's own orders (13c-3), as Mission Control printed it when the order was packed.
-- No row: not packed yet, a test order, or the invoice was cancelled.
SELECT v.number, v.pdf
FROM content_public.order_invoices_v1 v
JOIN commerce.orders o ON o.number = v.order_number
WHERE o.number = sqlc.arg(number)::text AND o.customer_id = sqlc.arg(customer_id)::uuid AND NOT o.is_test;

-- name: OrderInvoiceCopy :one
-- The order's tax invoice for the On its way email (13c-3). No row: there is none to attach.
SELECT v.number, v.pdf
FROM content_public.order_invoices_v1 v
JOIN commerce.orders o ON o.number = v.order_number
WHERE o.id = sqlc.arg(id)::uuid AND NOT o.is_test;

-- name: SellerForMail :one
-- The seller as a receipt or refund voucher names it (13c-4), from Mission Control's newest Seller details.
SELECT legal_name, trade_name, gstin, state_code, address_line1, address_line2, city, pincode, signatory_name, signatory_title
FROM content_public.seller_v1;

-- Cancellation requests (S10a1-2): the shopper asks, the team or the 24 hour sweep decides.

-- name: OpenCancelRequest :execrows
-- Asked under the order's lock by the caller, so it never races a packing. A second ask while one is open is nothing.
INSERT INTO commerce.cancel_requests (order_id, reason) VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(reason)::text)
ON CONFLICT (order_id) WHERE state = 'open' DO NOTHING;

-- name: CloseCancelRequest :execrows
UPDATE commerce.cancel_requests
SET state = sqlc.arg(state)::text, decided_at = now(), decided_by = sqlc.arg(decided_by)::text, note = sqlc.arg(note)::text
WHERE order_id = sqlc.arg(order_id)::uuid AND state = 'open';

-- name: DueCancelRequests :many
-- Open requests the sweep settles: asked before the cut off on a paid order, or on an order cancelled meanwhile.
-- Pack refuses an order with an open request, so no other state can hold one. Oldest first.
SELECT r.order_id, r.reason, o.status FROM commerce.cancel_requests r JOIN commerce.orders o ON o.id = r.order_id
WHERE r.state = 'open' AND ((r.requested_at <= sqlc.arg(before)::timestamptz AND o.status = 'paid') OR o.status IN ('cancelled', 'refunded'))
ORDER BY r.requested_at
LIMIT 50;

-- name: CancelRequestIsOpen :one
SELECT EXISTS (SELECT 1 FROM commerce.cancel_requests WHERE order_id = sqlc.arg(order_id)::uuid AND state = 'open')::bool AS open;
