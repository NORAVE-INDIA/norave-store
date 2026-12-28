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
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = p.id)
ORDER BY cp.position, p.id
LIMIT 500;

-- name: CountCollectionProducts :many
-- How many buyable live products each collection holds, and the first of them in the owner's order (collections with
-- none are absent). hidden is the side whose own pieces are left out (men or women), empty for the whole store. With
-- his hidden, hers come before the ones for everyone, as her pages show them.
SELECT cp.collection_id, count(*)::int AS products,
       ((array_agg(cp.product_id ORDER BY (sqlc.arg(hidden)::text = 'men' AND m.made_for IS DISTINCT FROM 'women'), cp.position, cp.product_id))[1])::uuid AS first_product
FROM catalog_public.collection_products_v1 cp
LEFT JOIN catalog_public.product_audience_v1 m ON m.id = cp.product_id
WHERE EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = cp.product_id)
  AND NOT EXISTS (SELECT 1 FROM catalog_public.product_audience_v1 a WHERE a.id = cp.product_id AND a.made_for = sqlc.arg(hidden)::text)
GROUP BY cp.collection_id;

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
