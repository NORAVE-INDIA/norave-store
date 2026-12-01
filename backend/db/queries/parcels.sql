-- Where each parcel is (tracking step T2): the scans Shiprocket sends, kept in our words.

-- name: OrderByAWB :one
-- The dispatched order a tracking number belongs to (the newest, should a number ever be reused).
SELECT id, number FROM commerce.orders
WHERE lower(awb) = lower(sqlc.arg(awb)::text) AND status IN ('shipped', 'delivered', 'returned')
ORDER BY shipped_at DESC NULLS LAST LIMIT 1;

-- name: SaveParcel :exec
-- The parcel's latest step and expected day. An unknown step keeps the last known one.
INSERT INTO commerce.parcels (order_id, awb, step, expected_by)
VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(awb)::text, sqlc.arg(step)::text, sqlc.narg(expected_by)::timestamptz)
ON CONFLICT (order_id) DO UPDATE SET
    awb = EXCLUDED.awb,
    step = CASE WHEN EXCLUDED.step = '' THEN commerce.parcels.step ELSE EXCLUDED.step END,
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
