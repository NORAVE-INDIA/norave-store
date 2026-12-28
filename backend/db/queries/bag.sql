-- S8a The bag without an account. A bag is found only by the SHA-256 of the key its browser holds.

-- name: GetBagByKey :one
-- Only a guest bag: a key never opens a bag that belongs to an account (S8b-3), so a device that kept an old key after
-- signing out starts a new bag. The row is locked for the change, so two adds at once cannot pass the 20 piece limit.
SELECT id FROM commerce.bags
WHERE key_hash = sqlc.arg(key_hash)::bytea AND customer_id IS NULL AND expires_at > now()
FOR UPDATE;

-- name: LockAccountBag :exec
-- S8b-3. Holds the account's bag for this transaction, so two tabs merging or adding at once make one bag.
SELECT pg_advisory_xact_lock(hashtextextended('bag:' || sqlc.arg(customer_id)::uuid::text, 0));

-- name: DropExpiredAccountBag :exec
-- An account's bag past its 30 days is let go before a new one is made (one bag per account).
DELETE FROM commerce.bags WHERE customer_id = sqlc.arg(customer_id)::uuid AND expires_at <= now();

-- name: GetAccountBag :one
SELECT id FROM commerce.bags WHERE customer_id = sqlc.arg(customer_id)::uuid AND expires_at > now();

-- name: InsertAccountBag :one
-- The key is random and never given out: an account's bag is found by the account, never by a key.
INSERT INTO commerce.bags (key_hash, customer_id, visit_id, expires_at)
VALUES (sqlc.arg(key_hash)::bytea, sqlc.arg(customer_id)::uuid, sqlc.narg(visit_id)::uuid, sqlc.arg(expires_at))
RETURNING id;

-- name: AdoptBag :execrows
-- A guest bag becomes the account's bag when the account has none.
UPDATE commerce.bags SET customer_id = sqlc.arg(customer_id)::uuid, updated_at = now()
WHERE id = sqlc.arg(id) AND customer_id IS NULL;

-- name: DeleteBag :exec
DELETE FROM commerce.bags WHERE id = sqlc.arg(id);

-- name: PutBagLine :exec
-- A merge (S8b-3): the line at exactly this quantity, keeping the price it was first added at. A line already there
-- keeps its own price and takes the quantity the merge worked out.
INSERT INTO commerce.bag_lines (bag_id, variant_id, quantity, price_paise_added)
VALUES (sqlc.arg(bag_id), sqlc.arg(variant_id), sqlc.arg(quantity), sqlc.arg(price_paise))
ON CONFLICT (bag_id, variant_id, options) DO UPDATE SET quantity = excluded.quantity, updated_at = now();

-- name: BagHasVariant :one
SELECT EXISTS (
    SELECT 1 FROM commerce.bag_lines WHERE bag_id = sqlc.arg(bag_id) AND variant_id = sqlc.arg(variant_id)
)::boolean;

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
-- A size and its product, with the selling state that decides whether it can go in a bag. A Pre-order piece goes in
-- only while its batch takes reservations (S8c): otherwise the state says batch_full or batch_closed.
SELECT v.id, coalesce(p.slug, '')::text AS slug, coalesce(v.size, '')::text AS size,
       coalesce(v.price_paise, 0)::bigint AS price_paise, coalesce(v.available, 0)::int AS available,
       CASE WHEN p.sell_state = 'preorder' AND b.product_id IS NULL THEN 'batch_closed'
            WHEN p.sell_state = 'preorder' AND NOT coalesce(b.taking, false) AND b.held >= b.pieces THEN 'batch_full'
            WHEN p.sell_state = 'preorder' AND NOT coalesce(b.taking, false) THEN 'batch_closed'
            ELSE coalesce(p.sell_state, 'notify') END::text AS sell_state
FROM catalog_public.variants_v3 v
JOIN catalog_public.products_v1 p ON p.id = v.product_id
LEFT JOIN catalog_public.batches_v1 b ON b.product_id = p.id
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
       CASE WHEN p.sell_state = 'preorder' AND b.product_id IS NULL THEN 'batch_closed'
            WHEN p.sell_state = 'preorder' AND NOT coalesce(b.taking, false) AND b.held >= b.pieces THEN 'batch_full'
            WHEN p.sell_state = 'preorder' AND NOT coalesce(b.taking, false) THEN 'batch_closed'
            ELSE coalesce(p.sell_state, 'gone') END::text AS sell_state, coalesce(v.available, 0)::int AS available
FROM commerce.bag_lines l
LEFT JOIN catalog_public.variants_v3 v ON v.id = l.variant_id
LEFT JOIN catalog_public.products_v1 p ON p.id = v.product_id
LEFT JOIN catalog_public.batches_v1 b ON b.product_id = p.id
WHERE l.id = sqlc.arg(id) AND l.bag_id = sqlc.arg(bag_id);

-- name: SetBagLineQuantity :execrows
UPDATE commerce.bag_lines SET quantity = sqlc.arg(quantity), updated_at = now()
WHERE id = sqlc.arg(id) AND bag_id = sqlc.arg(bag_id);

-- name: RemoveBagLine :execrows
DELETE FROM commerce.bag_lines WHERE id = sqlc.arg(id) AND bag_id = sqlc.arg(bag_id);

-- name: ListBagLines :many
-- The lines with today's product, size, price and stock. A size or product that is gone comes back with
-- sell_state 'gone', so the bag can say it is no longer available; a Pre-order piece whose batch is not taking
-- reservations comes back as batch_full or batch_closed, with its batch number and dispatch date.
SELECT l.id, l.variant_id, l.quantity, l.price_paise_added, coalesce(p.id::text, '')::text AS product_id,
       coalesce(p.slug, '')::text AS slug, coalesce(p.name, '')::text AS name,
       CASE WHEN p.sell_state = 'preorder' AND b.product_id IS NULL THEN 'batch_closed'
            WHEN p.sell_state = 'preorder' AND NOT coalesce(b.taking, false) AND b.held >= b.pieces THEN 'batch_full'
            WHEN p.sell_state = 'preorder' AND NOT coalesce(b.taking, false) THEN 'batch_closed'
            ELSE coalesce(p.sell_state, 'gone') END::text AS sell_state,
       b.number AS batch_number, b.dispatch_by AS batch_dispatch_by,
       coalesce(v.size, '')::text AS size, coalesce(v.colour, '')::text AS colour,
       EXISTS (SELECT 1 FROM catalog_public.variants_v3 o WHERE o.product_id = v.product_id AND o.size <> v.size)::bool AS other_sizes,
       coalesce(v.price_paise, 0)::bigint AS price_paise, v.mrp_paise, coalesce(v.available, 0)::int AS available,
       img.alt_text AS image_alt, img.width AS image_width, img.height AS image_height, img.variants AS image_variants
FROM commerce.bag_lines l
LEFT JOIN catalog_public.variants_v3 v ON v.id = l.variant_id
LEFT JOIN catalog_public.products_v1 p ON p.id = v.product_id
LEFT JOIN catalog_public.batches_v1 b ON b.product_id = p.id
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
