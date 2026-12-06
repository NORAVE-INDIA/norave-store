-- Share links on the store (Phase 17, step 17b). Links are made in Mission Control and read here by their key's hash;
-- every write goes through the commerce.share_* functions (migration 00040).

-- name: ShareLinkByHash :one
-- A live link (switched on, not ended) by its key's hash, with the collection's address when it shares one. A link to a
-- collection no longer live on the store is not found.
SELECT s.id::text AS id, s.kind, s.gate, COALESCE(c.slug, '')::text AS collection_slug, COALESCE(c.name, '')::text AS collection_name
FROM catalog_public.share_links_v1 s
LEFT JOIN catalog_public.collections_v1 c ON c.id = s.collection_id
WHERE s.key_hash = sqlc.arg(key_hash)::bytea AND (s.kind = 'lookbook' OR c.id IS NOT NULL);

-- name: ShareCodePut :one
SELECT commerce.share_code_put(sqlc.arg(secret_hash)::bytea, sqlc.arg(link_id)::uuid, sqlc.arg(email)::text,
    sqlc.arg(code_hash)::bytea, sqlc.arg(network)::text)::boolean AS send;

-- name: ShareCodeDrop :exec
SELECT commerce.share_code_drop(sqlc.arg(secret_hash)::bytea);

-- name: ShareOpen :one
SELECT commerce.share_open(sqlc.arg(link_id)::uuid, sqlc.narg(secret_hash)::bytea, sqlc.narg(code_hash)::bytea,
    sqlc.arg(token_hash)::bytea)::text AS result;

-- name: ShareViewer :one
SELECT v.found::boolean AS found, coalesce(v.email, '')::text AS email
FROM commerce.share_viewer(sqlc.arg(link_id)::uuid, sqlc.arg(token_hash)::bytea) AS v;

-- name: ShareSeen :exec
SELECT commerce.share_seen(sqlc.arg(link_id)::uuid, sqlc.arg(token_hash)::bytea, sqlc.arg(seconds)::int, sqlc.arg(look)::text);

-- name: SharePurge :exec
SELECT commerce.share_purge();
