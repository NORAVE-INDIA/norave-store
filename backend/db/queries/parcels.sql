-- Where each parcel is (tracking step T2): the scans Shiprocket sends, kept in our words.

-- name: OrderByAWB :one
-- The dispatched order a tracking number belongs to (the newest, should a number ever be reused).
SELECT id, number FROM commerce.orders
WHERE lower(awb) = lower(sqlc.arg(awb)::text) AND status IN ('shipped', 'delivered', 'returned')
ORDER BY shipped_at DESC NULLS LAST LIMIT 1;

-- name: SaveParcel :exec
-- The parcel's latest step and expected day. An unknown step keeps the last known one. A number Shiprocket does not
-- know is saved with no step, so the hourly check moves on to the others.
INSERT INTO commerce.parcels (order_id, awb, step, expected_by)
VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(awb)::text, sqlc.arg(step)::text, sqlc.narg(expected_by)::timestamptz)
ON CONFLICT (order_id) DO UPDATE SET
    awb = EXCLUDED.awb,
    -- Delivered stays delivered: a late or resent older update never moves a parcel back.
    step = CASE WHEN EXCLUDED.step = '' OR commerce.parcels.step = 'delivered' THEN commerce.parcels.step ELSE EXCLUDED.step END,
    expected_by = coalesce(EXCLUDED.expected_by, commerce.parcels.expected_by),
    last_tracked_at = now(),
    updated_at = now();

-- name: AddParcelEvent :exec
-- One scan, once.
INSERT INTO commerce.parcel_events (order_id, at, step, city, activity, sr_status)
VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(at)::timestamptz, sqlc.arg(step)::text, sqlc.arg(city)::text, sqlc.arg(activity)::text, sqlc.narg(sr_status)::int)
ON CONFLICT ON CONSTRAINT parcel_events_once DO NOTHING;

-- name: ParcelsToCheck :many
-- Parcels on the road with no news since sqlc.arg(before): the hourly safety net asks Shiprocket about them, 50 at
-- most (Shiprocket's limit for one call).
SELECT o.id, o.awb::text AS awb
FROM commerce.orders o
LEFT JOIN commerce.parcels p ON p.order_id = o.id
WHERE o.status = 'shipped' AND o.awb IS NOT NULL AND (p.order_id IS NULL OR p.last_tracked_at < sqlc.arg(before)::timestamptz)
ORDER BY coalesce(p.last_tracked_at, o.shipped_at) NULLS FIRST
LIMIT 50;

-- name: SaveTrackLink :exec
-- The order's tracking key, made once (tracking step T3); a second try keeps the first.
INSERT INTO commerce.track_links (order_id, token) VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(token)::text)
ON CONFLICT (order_id) DO NOTHING;

-- name: TrackLinkOf :one
SELECT token FROM commerce.track_links WHERE order_id = sqlc.arg(order_id)::uuid;

-- name: OrderEmailByTrackLink :one
-- The email an order was placed with, when the number and its tracking key match (so the page reads the order the
-- same way Track your order does).
SELECT o.email::text AS email
FROM commerce.track_links t JOIN commerce.orders o ON o.id = t.order_id
WHERE o.number = sqlc.arg(number)::text AND t.token = sqlc.arg(token)::text;

-- name: ShopperParcel :one
-- Where the parcel is, as a shopper may see it: the step and the expected day.
SELECT step, expected_by FROM commerce.parcels WHERE order_id = sqlc.arg(order_id)::uuid;

-- name: ShopperParcelEvents :many
-- The parcel's scans a shopper may see: each step with its town and time, the newest first, no courier words.
SELECT at, step, city FROM commerce.parcel_events
WHERE order_id = sqlc.arg(order_id)::uuid AND step <> ''
ORDER BY at DESC
LIMIT 30;
