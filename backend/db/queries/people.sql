-- name: FindJoinableProduct :one
-- A live product with something to buy, its selling state and whether its batch takes reservations: a Notify me
-- list is open while it is 'notify', and on a Pre-order product while no batch takes reservations (S8c).
SELECT p.id, coalesce(p.sell_state, 'notify')::text AS sell_state,
       coalesce((SELECT b.taking FROM catalog_public.batches_v1 b WHERE b.product_id = p.id), false)::boolean AS taking
FROM catalog_public.products_v1 p
WHERE p.slug = sqlc.arg(slug)::text
  AND EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = p.id);

-- name: FindJoinableSize :one
-- One size of a live Ready to ship piece, by its variant id (G3): its list is open while that size is sold out. slug is
-- the piece's page, which the join's event names.
SELECT v.id, p.slug::text AS slug, (p.sell_state = 'ready' AND v.available <= 0)::boolean AS open
FROM catalog_public.variants_v3 v
JOIN catalog_public.products_v1 p ON p.id = v.product_id
WHERE v.id = sqlc.arg(id)::uuid;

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
             AND EXISTS (SELECT 1 FROM catalog_public.variants_v3 v WHERE v.product_id = p.id)
       ) AS open
FROM catalog_public.collections_v1 c
WHERE c.slug = sqlc.arg(slug)::text;

-- name: GetCustomerByPhone :one
SELECT id, phone, coalesce(email::text, '')::text AS email
FROM commerce.customers
WHERE phone = sqlc.arg(phone)::text AND anonymised_at IS NULL;

-- name: GetCustomerByEmail :one
-- The email column is case insensitive, so the comparison must be too.
SELECT id, phone, coalesce(email::text, '')::text AS email
FROM commerce.customers
WHERE email = sqlc.arg(email)::citext AND anonymised_at IS NULL;

-- name: GetCustomerByToken :one
-- The person a one tap token belongs to, while it has not run out. The token is stored only as its SHA-256.
SELECT c.id, c.phone, coalesce(c.email::text, '')::text AS email
FROM commerce.customer_tokens t
JOIN commerce.customers c ON c.id = t.customer_id
WHERE t.token_hash = sqlc.arg(token_hash)::bytea AND t.expires_at > now() AND c.anonymised_at IS NULL;

-- name: GetCustomerByID :one
-- S8b-3. The signed in shopper, for a one tap join with the account (the session was checked first).
-- contact_ok as on the account page (GetShopper), so a guest's list consent does not skip AgreeAsShopper.
SELECT c.id, c.phone, coalesce(c.email::text, '')::text AS email,
       (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL)))::boolean AS contact_ok
FROM commerce.customers c
WHERE c.id = sqlc.arg(id)::uuid AND c.anonymised_at IS NULL;

-- name: AgreeAsShopper :one
-- S8b-3. A signed in shopper who ticked "Also email me when any new batch opens" beside Notify me. Through the
-- guarded function, so the time they agreed is kept too.
SELECT commerce.update_shopper(sqlc.arg(token_hash)::bytea, NULL, true, NULL, 'notify', sqlc.arg(words)::text)::boolean AS updated;

-- name: InsertConsent :exec
-- Phase 6a: a guest's Notify me join (a yes for that one list) or a signup form's yes to every new batch, with the
-- words the form showed.
INSERT INTO commerce.consents (customer_id, channel, yes, place, words, list_kind, list_id)
VALUES (sqlc.arg(customer_id)::uuid, sqlc.arg(channel)::text, true, sqlc.arg(place)::text, sqlc.arg(words)::text,
        sqlc.narg(list_kind)::text, sqlc.narg(list_id)::uuid);

-- name: InsertCustomer :one
-- Makes a person, agreed to be contacted (the form says how the details are used). Nothing is returned when the
-- number or email was taken a moment ago by someone else; the caller reads that person instead.
INSERT INTO commerce.customers (phone, email, contact_ok, first_visit_id)
VALUES (sqlc.narg(phone)::text, nullif(sqlc.arg(email)::text, '')::citext, true, sqlc.narg(first_visit_id)::uuid)
ON CONFLICT DO NOTHING
RETURNING id, phone, coalesce(email::text, '')::text AS email;

-- name: InsertListJoin :execrows
-- One row per person and list: a second join changes nothing and returns 0, unless they were told since the first,
-- when asking again starts a new wait.
-- told_ok: a signed in shopper said yes to being told about this list (S8b-3).
INSERT INTO commerce.list_joins (customer_id, list_kind, list_id, visit_id, told_ok)
VALUES (sqlc.arg(customer_id), sqlc.arg(list_kind), sqlc.arg(list_id), sqlc.narg(visit_id), sqlc.arg(told_ok))
ON CONFLICT (customer_id, list_kind, list_id) DO UPDATE
SET joined_at = now(), told_at = NULL, visit_id = EXCLUDED.visit_id, told_ok = commerce.list_joins.told_ok OR EXCLUDED.told_ok
WHERE commerce.list_joins.told_at IS NOT NULL;

-- name: MarkJoinToldOK :exec
-- S8b-3. A signed in shopper tapping Notify me on a list they were already on says yes to being told about it.
UPDATE commerce.list_joins SET told_ok = true
WHERE customer_id = sqlc.arg(customer_id) AND list_kind = sqlc.arg(list_kind) AND list_id = sqlc.arg(list_id) AND NOT told_ok;

-- name: InsertCustomerToken :exec
INSERT INTO commerce.customer_tokens (token_hash, customer_id, expires_at)
VALUES (sqlc.arg(token_hash), sqlc.arg(customer_id), sqlc.arg(expires_at));

-- name: RemoveCustomerToken :exec
DELETE FROM commerce.customer_tokens WHERE token_hash = sqlc.arg(token_hash)::bytea;

-- name: RemoveExpiredCustomerTokens :exec
-- Tidies a person's old tokens whenever they get a new one.
DELETE FROM commerce.customer_tokens WHERE customer_id = sqlc.arg(customer_id) AND expires_at <= now();

-- name: KeepNewestCustomerTokens :exec
-- A person keeps at most their newest tokens (one per browser), so typing a number again and again cannot pile
-- tokens up.
DELETE FROM commerce.customer_tokens AS d
WHERE d.customer_id = sqlc.arg(customer_id)
  AND d.token_hash NOT IN (
      SELECT t.token_hash FROM commerce.customer_tokens t
      WHERE t.customer_id = sqlc.arg(customer_id)
      ORDER BY t.created_at DESC, t.token_hash
      LIMIT sqlc.arg(keep)::int
  );

-- name: RemoveAllExpiredCustomerTokens :execrows
-- The hourly job: every token past its time, for everyone.
DELETE FROM commerce.customer_tokens WHERE expires_at <= now();

-- name: LinkCustomerVisitor :exec
-- Ties a visitor number (only with Allow) to a person. A visitor number belongs to one person: the latest wins.
INSERT INTO commerce.customer_visitors (visitor_id, customer_id)
VALUES (sqlc.arg(visitor_id), sqlc.arg(customer_id))
ON CONFLICT (visitor_id) DO UPDATE SET customer_id = EXCLUDED.customer_id, linked_at = now();

-- name: VisitKnown :one
SELECT EXISTS (SELECT 1 FROM analytics.visits WHERE id = sqlc.arg(id)) AS known;

-- name: MarkCustomerSignup :one
-- A signup form's yes to every new batch. It agrees again (someone who once turned batch emails off and signs up now
-- means it); the first page and time stay. first is true when this was their first signup. was_yes: they had already
-- said yes to every new batch (the account page's rule), so the signup is no new choice and gets no record (Phase 6a).
WITH before AS (
    SELECT c.signup_page IS NULL AS first,
           (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL))) AS was_yes
    FROM commerce.customers c WHERE c.id = sqlc.arg(id)::uuid FOR UPDATE
)
UPDATE commerce.customers c
SET contact_ok  = true,
    signup_page = COALESCE(c.signup_page, sqlc.arg(page)::text),
    signup_at   = COALESCE(c.signup_at, now())
FROM before
WHERE c.id = sqlc.arg(id)::uuid
RETURNING before.first::boolean AS first, before.was_yes::boolean AS was_yes;

-- name: FindSignupPage :one
-- A signup form's page: the home page, or a published page that is not hidden. Anything else is not a real page, so
-- nobody can label a person with a made up one.
SELECT (sqlc.arg(slug)::text = 'home' OR EXISTS (
    SELECT 1 FROM content_public.site_v1 s, jsonb_array_elements(COALESCE(s.payload->'pages'->'list', '[]'::jsonb)) p
    WHERE p->>'slug' = sqlc.arg(slug)::text AND COALESCE(p->>'hidden', 'false') <> 'true'
))::boolean AS found;

-- name: SignupOffers :one
-- A signup form's ticked offers box (commerce.signup_offers, step 15g): true when the yes is new.
SELECT commerce.signup_offers(sqlc.arg(customer_id)::uuid, sqlc.arg(words)::text)::boolean AS agreed;
