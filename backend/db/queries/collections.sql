-- name: ListCollections :many
-- Every live collection in the owner's order, with its cover keys.
SELECT id, slug, name, description, seo_title, seo_description, position, cover_alt, cover_width, cover_height, cover_variants
FROM catalog_public.collections_v1
ORDER BY position, id;

-- name: GetCollectionBySlug :one
SELECT id, slug, name, description, seo_title, seo_description, position, cover_alt, cover_width, cover_height, cover_variants
FROM catalog_public.collections_v1
WHERE slug = $1;

-- name: ListCollectionProducts :many
-- The live products of one collection that have something to buy, in the owner's order. Capped at 500.
SELECT p.id, p.slug, p.name, coalesce(p.sell_state, 'notify')::text AS sell_state
FROM catalog_public.collection_products_v1 cp
JOIN catalog_public.products_v1 p ON p.id = cp.product_id
WHERE cp.collection_id = sqlc.arg(collection_id)::uuid
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v2 v WHERE v.product_id = p.id)
ORDER BY cp.position, p.id
LIMIT 500;

-- name: CountCollectionProducts :many
-- How many buyable live products each collection holds (collections with none are absent).
SELECT cp.collection_id, count(*)::int AS products
FROM catalog_public.collection_products_v1 cp
WHERE EXISTS (SELECT 1 FROM catalog_public.variants_v2 v WHERE v.product_id = cp.product_id)
GROUP BY cp.collection_id;

-- name: SearchProducts :many
-- Live buyable products whose name holds the text (the caller escapes it into a pattern), names that start with it
-- first. Capped at 200.
SELECT id, slug, name, coalesce(sell_state, 'notify')::text AS sell_state
FROM catalog_public.products_v1
WHERE name ILIKE sqlc.arg(pattern)::text ESCAPE '\'
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v2 v WHERE v.product_id = catalog_public.products_v1.id)
ORDER BY (name ILIKE sqlc.arg(prefix_pattern)::text ESCAPE '\') DESC, name, id
LIMIT 200;

-- name: SearchCollections :many
-- Live collections whose name holds the text, in the owner's order.
SELECT slug, name
FROM catalog_public.collections_v1
WHERE name ILIKE sqlc.arg(pattern)::text ESCAPE '\'
ORDER BY position, id
LIMIT 4;

-- name: GetProductLegal :one
SELECT id, country_of_origin, maker_kind, maker_name, maker_address, net_quantity_count, net_quantity_unit,
       made_on, made_kind, care_name, care_phone, care_email
FROM catalog_public.product_legal_v1
WHERE id = $1;

-- name: ListCollectionsOfProduct :many
-- The live collections that hold a product, in the owner's order.
SELECT c.slug, c.name
FROM catalog_public.collection_products_v1 cp
JOIN catalog_public.collections_v1 c ON c.id = cp.collection_id
WHERE cp.product_id = $1
ORDER BY c.position, c.id;

-- name: ListCollectionMembers :many
-- Which live collection holds which product, for the search that reads a long sentence (owner, 10 Dec 2026).
SELECT cp.product_id, c.slug, c.name
FROM catalog_public.collection_products_v1 cp
JOIN catalog_public.collections_v1 c ON c.id = cp.collection_id;
