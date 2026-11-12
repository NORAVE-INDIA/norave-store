-- name: GetPublishedSite :one
-- The site content Mission Control published (used from step S5c).
SELECT version, payload, published_at
FROM content_public.site_v1;
