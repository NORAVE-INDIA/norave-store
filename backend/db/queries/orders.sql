-- S9a-2 The shopper's own orders: Your orders, the order page and Track your order. Only orders money was taken
-- for are shown; a checkout left unpaid is no order to the shopper.

-- name: ShopperOrders :many
SELECT o.number, o.status, o.total_paise, o.is_test, coalesce(o.paid_at, o.created_at)::timestamptz AS placed_at,
       coalesce((SELECT sum(l.quantity) FROM commerce.order_lines l WHERE l.order_id = o.id), 0)::int AS pieces,
       coalesce((SELECT r.status FROM commerce.refunds r WHERE r.order_id = o.id ORDER BY r.created_at DESC LIMIT 1), '')::text AS refund
FROM commerce.orders o
WHERE o.customer_id = sqlc.arg(customer_id)::uuid
  AND (o.paid_at IS NOT NULL OR EXISTS (SELECT 1 FROM commerce.payments p WHERE p.order_id = o.id AND p.status = 'captured'))
ORDER BY o.created_at DESC
LIMIT 50;

-- name: OrderForShopper :one
-- One order by number, for its owner (customer_id) or for Track your order (the email it was placed with).
SELECT o.id, o.number, o.status, o.subtotal_paise, o.shipping_paise, o.total_paise, o.is_test,
       coalesce(o.paid_at, o.created_at)::timestamptz AS placed_at,
       coalesce(o.ship_name, '')::text AS ship_name, coalesce(o.ship_line1, '')::text AS ship_line1,
       coalesce(o.ship_line2, '')::text AS ship_line2, coalesce(o.ship_landmark, '')::text AS ship_landmark,
       coalesce(o.ship_city, '')::text AS ship_city, coalesce(o.ship_state_code, '')::text AS ship_state_code,
       coalesce(o.ship_pincode, '')::text AS ship_pincode, coalesce(o.courier, '')::text AS courier,
       coalesce(o.awb, '')::text AS awb, coalesce(o.track_url, '')::text AS track_url, o.shipped_at, o.delivered_at,
       coalesce((SELECT r.status FROM commerce.refunds r WHERE r.order_id = o.id ORDER BY r.created_at DESC LIMIT 1), '')::text AS refund,
       coalesce((SELECT v.number FROM content_public.order_invoices_v1 v WHERE v.order_number = o.number), '')::text AS invoice_number,
       coalesce(rv.number, '')::text AS receipt_number, rv.issued_on AS receipt_on, coalesce(rv.amount_paise, 0)::bigint AS receipt_paise,
       coalesce(fv.number, '')::text AS refund_voucher_number, fv.issued_on AS refund_voucher_on,
       coalesce(fv.amount_paise, 0)::bigint AS refund_voucher_paise
FROM commerce.orders o
LEFT JOIN commerce.vouchers rv ON rv.order_id = o.id AND rv.kind = 'receipt'
LEFT JOIN commerce.vouchers fv ON fv.order_id = o.id AND fv.kind = 'refund'
WHERE o.number = sqlc.arg(number)::text
  AND (o.customer_id = sqlc.narg(customer_id)::uuid OR lower(o.email::text) = lower(sqlc.narg(email)::text))
  AND (o.paid_at IS NOT NULL OR EXISTS (SELECT 1 FROM commerce.payments p WHERE p.order_id = o.id AND p.status = 'captured'));

-- name: OrderLinesForShopper :many
SELECT l.product_name, l.size, l.colour, l.quantity, l.unit_price_paise, l.line_total_paise,
       (l.batch_id IS NOT NULL)::boolean AS preorder, coalesce(b.number, 0)::int AS batch_number,
       l.dispatch_by, coalesce(l.piece_nos, '{}')::int[] AS piece_nos
FROM commerce.order_lines l
LEFT JOIN catalog_public.batches_v1 b ON b.id = l.batch_id
WHERE l.order_id = sqlc.arg(order_id)::uuid
ORDER BY l.id;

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
      WHERE kind IN ('shipped', 'delivered', 'tracking', 'address', 'new_date') AND at > now() - interval '3 days'
      ORDER BY order_id, kind, at DESC) e
JOIN commerce.orders o ON o.id = e.order_id
WHERE e.status = 'failed' AND e.at < sqlc.arg(before)::timestamptz
  AND o.status = CASE e.kind WHEN 'delivered' THEN 'delivered' WHEN 'address' THEN 'paid' WHEN 'new_date' THEN 'paid' ELSE 'shipped' END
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
