-- S8a The bag without an account. A bag is found only by the SHA-256 of the key its browser holds.

-- name: GetBagByKey :one
SELECT id FROM commerce.bags WHERE key_hash = sqlc.arg(key_hash)::bytea AND expires_at > now();

-- name: InsertBag :one
INSERT INTO commerce.bags (key_hash, visit_id, expires_at)
VALUES (sqlc.arg(key_hash)::bytea, sqlc.narg(visit_id)::uuid, sqlc.arg(expires_at))
RETURNING id;

-- name: TouchBag :exec
-- A change keeps the bag another 30 days and remembers the visit it happened on.
UPDATE commerce.bags
SET updated_at = now(), expires_at = sqlc.arg(expires_at), visit_id = coalesce(sqlc.narg(visit_id)::uuid, visit_id)
WHERE id = sqlc.arg(id);

-- name: FindBagVariant :one
-- A size and its product, with the selling state that decides whether it can go in a bag.
SELECT v.id, coalesce(p.slug, '')::text AS slug, coalesce(v.size, '')::text AS size,
       coalesce(v.price_paise, 0)::bigint AS price_paise, coalesce(v.available, 0)::int AS available,
       coalesce(p.sell_state, 'notify')::text AS sell_state
FROM catalog_public.variants_v2 v
JOIN catalog_public.products_v1 p ON p.id = v.product_id
WHERE v.id = sqlc.arg(variant_id)::uuid;

-- name: CountBagLines :one
SELECT count(*)::int FROM commerce.bag_lines WHERE bag_id = sqlc.arg(bag_id);

-- name: AddBagLine :one
-- One line per size (and, later, per set of options): adding the same size again adds to its quantity, up to 10,
-- and keeps today's price, the one the shopper just saw. quantity_before is what the line held, so the event can
-- say how many were really added.
WITH before AS (
    SELECT quantity FROM commerce.bag_lines
    WHERE bag_id = sqlc.arg(bag_id) AND variant_id = sqlc.arg(variant_id) AND options = '{}'::jsonb
)
INSERT INTO commerce.bag_lines (bag_id, variant_id, quantity, price_paise_added)
VALUES (sqlc.arg(bag_id), sqlc.arg(variant_id), sqlc.arg(quantity), sqlc.arg(price_paise))
ON CONFLICT (bag_id, variant_id, options) DO UPDATE
SET quantity = least(10, commerce.bag_lines.quantity + excluded.quantity),
    price_paise_added = excluded.price_paise_added, updated_at = now()
RETURNING id, quantity, coalesce((SELECT quantity FROM before), 0)::int AS quantity_before;

-- name: GetBagLine :one
SELECT l.id, l.variant_id, l.quantity, coalesce(p.slug, '')::text AS slug, coalesce(v.size, '')::text AS size,
       coalesce(p.sell_state, 'gone')::text AS sell_state, coalesce(v.available, 0)::int AS available
FROM commerce.bag_lines l
LEFT JOIN catalog_public.variants_v2 v ON v.id = l.variant_id
LEFT JOIN catalog_public.products_v1 p ON p.id = v.product_id
WHERE l.id = sqlc.arg(id) AND l.bag_id = sqlc.arg(bag_id);

-- name: SetBagLineQuantity :execrows
UPDATE commerce.bag_lines SET quantity = sqlc.arg(quantity), updated_at = now()
WHERE id = sqlc.arg(id) AND bag_id = sqlc.arg(bag_id);

-- name: RemoveBagLine :execrows
DELETE FROM commerce.bag_lines WHERE id = sqlc.arg(id) AND bag_id = sqlc.arg(bag_id);

-- name: ListBagLines :many
-- The lines with today's product, size, price and stock. A size or product that is gone comes back with
-- sell_state 'gone', so the bag can say it is no longer available.
SELECT l.id, l.variant_id, l.quantity, l.price_paise_added,
       coalesce(p.slug, '')::text AS slug, coalesce(p.name, '')::text AS name,
       coalesce(p.sell_state, 'gone')::text AS sell_state,
       coalesce(v.size, '')::text AS size, coalesce(v.colour, '')::text AS colour,
       coalesce(v.price_paise, 0)::bigint AS price_paise, v.mrp_paise, coalesce(v.available, 0)::int AS available,
       img.alt_text AS image_alt, img.width AS image_width, img.height AS image_height, img.variants AS image_variants
FROM commerce.bag_lines l
LEFT JOIN catalog_public.variants_v2 v ON v.id = l.variant_id
LEFT JOIN catalog_public.products_v1 p ON p.id = v.product_id
LEFT JOIN LATERAL (
    SELECT i.alt_text, i.width, i.height, i.variants
    FROM catalog_public.product_images_v1 i
    WHERE i.product_id = p.id
    ORDER BY i.position
    LIMIT 1
) img ON true
WHERE l.bag_id = sqlc.arg(bag_id)
ORDER BY l.added_at, l.id;

-- name: RemoveExpiredBags :execrows
DELETE FROM commerce.bags WHERE expires_at <= now();
