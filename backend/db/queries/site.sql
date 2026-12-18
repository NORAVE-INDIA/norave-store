-- name: GetPublishedSite :one
-- The site content Mission Control published (used from step S5c).
SELECT version, payload, published_at
FROM content_public.site_v1;

-- name: GetSiteDraft :one
-- The draft a signed preview link points at (version and revision must both match). No row means the draft
-- has changed or is gone.
SELECT f.payload
FROM content_public.site_draft_v1(sqlc.arg(version)::int, sqlc.arg(revision)::int) AS f;

-- name: GetDeliveryWindow :one
-- How many working days a Ready to ship piece takes to leave us, and the courier after it (19f3), from Mission
-- Control's delivery settings (S9c).
SELECT ready_min_days, ready_max_days, courier_min_days, courier_max_days FROM content_public.delivery_v1;
