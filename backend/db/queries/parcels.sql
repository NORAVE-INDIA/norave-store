-- Where each parcel is (tracking step T2): the scans Shiprocket sends, kept in our words.

-- name: OrderByAWB :one
-- The dispatched order a tracking number belongs to (the newest, should a number ever be reused).
SELECT id, number FROM commerce.orders
WHERE lower(awb) = lower(sqlc.arg(awb)::text) AND status IN ('shipped', 'delivered', 'returned')
ORDER BY shipped_at DESC NULLS LAST LIMIT 1;

-- name: SaveParcel :exec
-- The parcel's step and expected day. A step moves only with a newer scan than the last applied, so a late or resent
-- older update never moves the parcel back; delivered stays delivered. A new tracking number (corrected in Mission
-- Control) starts the parcel over. An unknown step keeps the last known one. A number Shiprocket does not know is
-- saved with no step, so the hourly check moves on to the others.
INSERT INTO commerce.parcels (order_id, awb, step, expected_by, latest_scan_at)
VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(awb)::text, sqlc.arg(step)::text, sqlc.narg(expected_by)::timestamptz, sqlc.narg(latest_scan_at)::timestamptz)
ON CONFLICT (order_id) DO UPDATE SET
    step = CASE
        WHEN lower(commerce.parcels.awb) <> lower(EXCLUDED.awb) THEN EXCLUDED.step
        WHEN EXCLUDED.step = '' OR commerce.parcels.step = 'delivered' THEN commerce.parcels.step
        WHEN commerce.parcels.latest_scan_at IS NOT NULL AND (EXCLUDED.latest_scan_at IS NULL OR EXCLUDED.latest_scan_at < commerce.parcels.latest_scan_at)
            THEN commerce.parcels.step
        ELSE EXCLUDED.step END,
    expected_by = CASE WHEN lower(commerce.parcels.awb) <> lower(EXCLUDED.awb) THEN EXCLUDED.expected_by
        ELSE coalesce(EXCLUDED.expected_by, commerce.parcels.expected_by) END,
    latest_scan_at = CASE WHEN lower(commerce.parcels.awb) <> lower(EXCLUDED.awb) THEN EXCLUDED.latest_scan_at
        ELSE greatest(commerce.parcels.latest_scan_at, EXCLUDED.latest_scan_at) END,
    awb = EXCLUDED.awb,
    last_tracked_at = now(),
    updated_at = now();

-- name: AddParcelEvent :exec
-- One scan, once.
INSERT INTO commerce.parcel_events (order_id, awb, at, step, city, activity, sr_status)
VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(awb)::text, sqlc.arg(at)::timestamptz, sqlc.arg(step)::text, sqlc.arg(city)::text, sqlc.arg(activity)::text, sqlc.narg(sr_status)::int)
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

-- name: OrderIDByTrackLink :one
-- The order a tracking link opens, for its live room (Phase 1): only when the number and its key match.
SELECT o.id::text AS id
FROM commerce.track_links t JOIN commerce.orders o ON o.id = t.order_id
WHERE o.number = sqlc.arg(number)::text AND t.token = sqlc.arg(token)::text;

-- name: ShopperParcel :one
-- Where the parcel is, as a shopper may see it: the step and the expected day, for the order's current tracking
-- number only (a corrected number starts over).
SELECT p.step, p.expected_by FROM commerce.parcels p JOIN commerce.orders o ON o.id = p.order_id
WHERE p.order_id = sqlc.arg(order_id)::uuid AND lower(p.awb) = lower(o.awb);

-- name: ShopperParcelEvents :many
-- The parcel's scans a shopper may see: each step with its town and time, the newest first, no courier words.
SELECT e.id, e.at, e.step, e.city FROM commerce.parcel_events e JOIN commerce.orders o ON o.id = e.order_id
WHERE e.order_id = sqlc.arg(order_id)::uuid AND lower(e.awb) = lower(o.awb) AND e.step <> ''
ORDER BY e.at DESC
LIMIT 30;
