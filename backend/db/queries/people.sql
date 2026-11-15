-- name: FindJoinableProduct :one
-- A live product with something to buy and its selling state: a Notify me list exists only while it is 'notify'.
SELECT p.id, coalesce(p.sell_state, 'notify')::text AS sell_state
FROM catalog_public.products_v1 p
WHERE p.slug = sqlc.arg(slug)::text
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v2 v WHERE v.product_id = p.id);

-- name: FindJoinableCollection :one
-- A live collection and whether its own list is open: it is open while no product in it that has something to buy
-- is Pre-order or Ready to ship.
SELECT c.id,
       NOT EXISTS (
           SELECT 1
           FROM catalog_public.collection_products_v1 cp
           JOIN catalog_public.products_v1 p ON p.id = cp.product_id
           WHERE cp.collection_id = c.id
             AND p.sell_state IN ('preorder', 'ready')
             AND EXISTS (SELECT 1 FROM catalog_public.variants_v2 v WHERE v.product_id = p.id)
       ) AS open
FROM catalog_public.collections_v1 c
WHERE c.slug = sqlc.arg(slug)::text;

-- name: GetCustomerByPhone :one
SELECT id, phone, coalesce(email::text, '')::text AS email FROM commerce.customers WHERE phone = sqlc.arg(phone)::text;

-- name: GetCustomerByEmail :one
SELECT id, phone, coalesce(email::text, '')::text AS email FROM commerce.customers WHERE email = sqlc.arg(email)::text;

-- name: GetCustomerByToken :one
-- The person a one tap token belongs to, while it has not run out. The token is stored only as its SHA-256.
SELECT c.id, c.phone, coalesce(c.email::text, '')::text AS email
FROM commerce.customer_tokens t
JOIN commerce.customers c ON c.id = t.customer_id
WHERE t.token_hash = sqlc.arg(token_hash)::bytea AND t.expires_at > now();

-- name: InsertCustomer :one
-- Makes a person, agreed to be contacted (the form says how the details are used). Nothing is returned when the
-- number or email was taken a moment ago by someone else; the caller reads that person instead.
INSERT INTO commerce.customers (phone, email, contact_ok, first_visit_id)
VALUES (sqlc.narg(phone)::text, nullif(sqlc.arg(email)::text, '')::citext, true, sqlc.narg(first_visit_id)::uuid)
ON CONFLICT DO NOTHING
RETURNING id, phone, coalesce(email::text, '')::text AS email;

-- name: MarkContactOK :exec
UPDATE commerce.customers SET contact_ok = true WHERE id = sqlc.arg(id) AND NOT contact_ok;

-- name: InsertListJoin :execrows
-- One row per person and list: a second join changes nothing and returns 0.
INSERT INTO commerce.list_joins (customer_id, list_kind, list_id, visit_id)
VALUES (sqlc.arg(customer_id), sqlc.arg(list_kind), sqlc.arg(list_id), sqlc.narg(visit_id))
ON CONFLICT (customer_id, list_kind, list_id) DO NOTHING;

-- name: InsertCustomerToken :exec
INSERT INTO commerce.customer_tokens (token_hash, customer_id, expires_at)
VALUES (sqlc.arg(token_hash), sqlc.arg(customer_id), sqlc.arg(expires_at));

-- name: RemoveCustomerToken :exec
DELETE FROM commerce.customer_tokens WHERE token_hash = sqlc.arg(token_hash)::bytea;

-- name: RemoveExpiredCustomerTokens :exec
-- Tidies a person's old tokens whenever they get a new one.
DELETE FROM commerce.customer_tokens WHERE customer_id = sqlc.arg(customer_id) AND expires_at <= now();

-- name: LinkCustomerVisitor :exec
-- Ties a visitor number (only with Allow) to a person. A visitor number belongs to one person: the latest wins.
INSERT INTO commerce.customer_visitors (visitor_id, customer_id)
VALUES (sqlc.arg(visitor_id), sqlc.arg(customer_id))
ON CONFLICT (visitor_id) DO UPDATE SET customer_id = EXCLUDED.customer_id, linked_at = now();

-- name: VisitKnown :one
SELECT EXISTS (SELECT 1 FROM analytics.visits WHERE id = sqlc.arg(id)) AS known;
