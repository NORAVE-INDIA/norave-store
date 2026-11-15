-- name: GetPublishedSite :one
-- The site content Mission Control published (used from step S5c).
SELECT version, payload, published_at
FROM content_public.site_v1;

-- name: GetSiteDraft :one
-- The draft a signed preview link points at (version and revision must both match). No row means the draft
-- has changed or is gone.
SELECT f.payload
FROM content_public.site_draft_v1(sqlc.arg(version)::int, sqlc.arg(revision)::int) AS f;
