-- name: ListCatalogProducts :many
-- One page of live products, ordered by name then id. The first page passes an
-- empty name and the nil uuid, which sort before every real product.
SELECT id, slug, name, description, coalesce(sell_state, 'notify')::text AS sell_state, updated_at
FROM catalog_public.products_v1
WHERE (name, id) > (sqlc.arg(after_name)::text, sqlc.arg(after_id)::uuid)
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = catalog_public.products_v1.id)
ORDER BY name, id
LIMIT sqlc.arg(page_size)::int;

-- name: GetCatalogProductBySlug :one
-- Products with no variants have no price, so the store does not show them. The search title and description
-- the owner wrote in Mission Control come along, empty when there are none, and so do the product's details and
-- questions (Phase 2), empty lists when there are none, and the size chart and fit note (Phase 4), empty when none.
-- Made for (R4) is men, women or everyone.
SELECT p.id, p.slug, p.name, p.description, coalesce(p.sell_state, 'notify')::text AS sell_state,
       coalesce(s.seo_title, '')::text AS seo_title, coalesce(s.seo_description, '')::text AS seo_description,
       coalesce(st.details, '[]'::jsonb) AS details, coalesce(st.questions, '[]'::jsonb) AS questions,
       coalesce(f.fit_note, '')::text AS fit_note, coalesce(f.chart_kind, '')::text AS chart_kind,
       coalesce(f.chart_columns, '[]'::jsonb) AS chart_columns, coalesce(f.chart_rows, '[]'::jsonb) AS chart_rows,
       coalesce(f.chart_note, '')::text AS chart_note, coalesce(a.made_for, '')::text AS made_for
FROM catalog_public.products_v1 p
LEFT JOIN catalog_public.product_seo_v1 s ON s.id = p.id
LEFT JOIN catalog_public.product_story_v1 st ON st.id = p.id
LEFT JOIN catalog_public.product_fit_v1 f ON f.id = p.id
LEFT JOIN catalog_public.product_audience_v1 a ON a.id = p.id
WHERE p.slug = $1
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = p.id);

-- name: ListCatalogVariants :many
SELECT id, product_id, sku, size, colour, price_paise, mrp_paise, position, available, low_stock_threshold, offer_ends_at
FROM catalog_public.variants_v3
WHERE product_id = ANY(sqlc.arg(product_ids)::uuid[])
ORDER BY product_id, position, id;

-- name: ListCatalogImages :many
SELECT product_id, position, alt_text, width, height, variants
FROM catalog_public.product_images_v1
WHERE product_id = ANY(sqlc.arg(product_ids)::uuid[])
ORDER BY product_id, position;

-- name: ListLooks :many
-- Every look the owner has switched on for a side, in runway order, looks for both sides among them. The view already
-- holds back looks without a ready photo and pieces of products that are not live. pieces is a list of
-- {product_id, x, y} in pin order, shots the closer photos beside a scene.
SELECT id, position, side, kind, title, line, focus_x, focus_y, asset_id, alt_text, width, height, variants, pieces, shots
FROM catalog_public.looks_v2
WHERE side IN (sqlc.arg(side)::text, 'both')
ORDER BY position, id;

-- name: ListLooksWithProduct :many
-- The looks a product is tagged in, of either side, in runway order, for its product page.
SELECT id, position, side, kind, title, line, focus_x, focus_y, asset_id, alt_text, width, height, variants, pieces, shots
FROM catalog_public.looks_v2
WHERE pieces @> jsonb_build_array(jsonb_build_object('product_id', sqlc.arg(product_id)::uuid))
ORDER BY position, id;

-- name: ListProductAudiences :many
-- Who each live product is made for: men, women or everyone.
SELECT id, made_for FROM catalog_public.product_audience_v1;

-- name: ListCatalogProductsByIDs :many
-- Live products by id, for the pieces worn in a look.
SELECT id, slug, name, coalesce(sell_state, 'notify')::text AS sell_state
FROM catalog_public.products_v1
WHERE id = ANY(sqlc.arg(ids)::uuid[])
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = catalog_public.products_v1.id);

-- name: ListProductPairs :many
-- The pieces to wear with a product (U4), in the order the team chose.
SELECT pair_id FROM catalog_public.product_pairs_v1 WHERE product_id = sqlc.arg(product_id)::uuid ORDER BY position;

-- name: ListCatalogProductIDsBySlugs :many
-- Live products by slug, for the pieces a shopper looked at lately (U3); the caller keeps the order asked for.
SELECT id
FROM catalog_public.products_v1
WHERE slug = ANY(sqlc.arg(slugs)::text[])
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = catalog_public.products_v1.id);

-- name: GetTrendingRail :one
-- One side's trending rail: its switch, words and style.
SELECT enabled, eyebrow, heading, style FROM content_public.trending_rail_v3 WHERE side = sqlc.arg(side)::text;

-- name: ListClothingRail :many
-- The clothing rail's own live products in rail order, with their cut-outs (none hangs the normal photo). Empty
-- while the rail is switched off.
SELECT product_id, position, hang, front_variants, front_width, front_height, back_variants, side_variants, model_key, model_credit
FROM catalog_public.clothing_rail_v1
ORDER BY position;

-- name: ListTrendingIDs :many
-- One side's starred live products in rail order. Empty while that rail is switched off.
SELECT product_id FROM catalog_public.trending_v2 WHERE side = sqlc.arg(side)::text ORDER BY position;

-- name: GetProductBatch :one
-- The latest batch of a live product that has opened (S8c), counted live: never cached, so the store's count is
-- the database's count.
SELECT b.number, b.pieces, b.held, b.go_ahead, b.closes_at, b.dispatch_by, b.extended, b.taking
FROM catalog_public.batches_v1 b
WHERE b.product_id = sqlc.arg(product_id)::uuid;

-- name: GetProductBatchBySlug :one
SELECT b.number, b.pieces, b.held, b.go_ahead, b.closes_at, b.dispatch_by, b.extended, b.taking
FROM catalog_public.batches_v1 b
JOIN catalog_public.products_v1 p ON p.id = b.product_id
WHERE p.slug = sqlc.arg(slug)::text;

-- name: GetSearchBot :one
-- Mission Control's Shop search bot: the words that teach the search how shoppers speak, and its chosen model.
SELECT prompt, enabled, model FROM content_public.search_bot_v1 LIMIT 1;

-- name: GetSearchNames :one
-- What shoppers call a piece when the store calls it something else, from the published site's New store words.
SELECT coalesce(payload->'frame'->>'search_names', '')::text AS names FROM content_public.site_v1 LIMIT 1;

-- name: GetProductCutout :one
-- A live product's see-through picture, for the season's window on the home page (W3), as long as a size of it shows.
SELECT p.name, c.variants, c.width, c.height, c.subject_box
FROM catalog_public.product_cutouts_v1 c
JOIN catalog_public.products_v1 p ON p.id = c.product_id
WHERE p.slug = sqlc.arg(slug)::text
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = p.id);
