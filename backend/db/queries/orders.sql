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
       coalesce((SELECT r.status FROM commerce.refunds r WHERE r.order_id = o.id ORDER BY r.created_at DESC LIMIT 1), '')::text AS refund
FROM commerce.orders o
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
