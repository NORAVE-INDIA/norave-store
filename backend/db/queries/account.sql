-- S8b shopper accounts. Sessions, Google sign ins and sign in flows are reached only through the guarded functions
-- of migration 00008; these queries only call them, and read the person a session belongs to.

-- name: PutAuthFlow :exec
SELECT commerce.auth_flow_put(
    sqlc.arg(secret_hash)::bytea, sqlc.arg(state)::text, sqlc.arg(nonce)::text, sqlc.arg(verifier)::text,
    sqlc.arg(next_path)::text);

-- name: TakeAuthFlow :one
SELECT f.state::text AS state, f.nonce::text AS nonce, f.verifier::text AS verifier,
       f.next_path::text AS next_path
FROM commerce.auth_flow_take(sqlc.arg(secret_hash)::bytea) AS f;

-- name: SignInGoogle :one
SELECT s.customer_id::uuid AS customer_id, s.is_new::boolean AS is_new, s.linked::boolean AS linked
FROM commerce.sign_in_google(
    sqlc.arg(subject)::text, sqlc.arg(email)::text, sqlc.arg(name)::text, sqlc.narg(photo)::text,
    sqlc.arg(token_hash)::bytea, sqlc.narg(old_hash)::bytea, sqlc.arg(device)::text, sqlc.narg(visit_id)::uuid) AS s;

-- name: SessionShopper :one
SELECT s.customer_id::uuid AS customer_id, s.session_id::uuid AS session_id
FROM commerce.session_shopper(sqlc.arg(token_hash)::bytea) AS s;

-- name: ShopperDevices :many
SELECT d.id::uuid AS id, d.device::text AS device, d.created_at::timestamptz AS created_at,
       d.last_seen_at::timestamptz AS last_seen_at, d.current::boolean AS current
FROM commerce.shopper_devices(sqlc.arg(token_hash)::bytea) AS d;

-- name: SignOut :one
SELECT commerce.sign_out(sqlc.arg(token_hash)::bytea, sqlc.narg(session_id)::uuid, sqlc.arg(all_devices)::boolean)::int AS ended;

-- name: UpdateShopper :one
-- Phase 6a: a changed batches, offers or review requests (8d) choice is recorded with where it was made and the words
-- shown.
SELECT commerce.update_shopper(sqlc.arg(token_hash)::bytea, sqlc.narg(name)::text, sqlc.narg(contact_ok)::boolean,
                               sqlc.narg(offers_ok)::boolean, sqlc.narg(place)::text, sqlc.narg(words)::text,
                               sqlc.narg(reviews_ok)::boolean)::boolean AS updated;

-- name: DeleteShopper :one
SELECT commerce.delete_shopper(sqlc.arg(token_hash)::bytea, sqlc.arg(email)::text)::text AS result;

-- name: ClearEndedSignIns :one
SELECT commerce.clear_ended_sign_ins()::int AS cleared;

-- name: GetShopper :one
-- The person behind a session (found through SessionShopper first), for the account page.
-- contact_ok is the shopper's own yes to every new batch, the rule of Mission Control's Every new batch list: a guest
-- kept with contact_ok true only for a list they joined is shown unticked.
SELECT c.id, coalesce(c.full_name, '')::text AS name, coalesce(c.email::text, '')::text AS email,
       (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL)))::boolean AS contact_ok, c.signed_up_at, coalesce(c.photo_url, '')::text AS photo,
       c.offers_ok, c.reviews_ok
FROM commerce.customers c
WHERE c.id = sqlc.arg(id)::uuid AND c.anonymised_at IS NULL;

-- S8b-6: email codes and passwords (migration 00009).

-- name: PutEmailCode :one
SELECT commerce.email_code_put(sqlc.arg(secret_hash)::bytea, sqlc.arg(email)::text, sqlc.arg(code_hash)::bytea,
    sqlc.arg(next_path)::text, sqlc.arg(network)::text)::boolean AS send;

-- name: DropEmailCode :exec
SELECT commerce.email_code_drop(sqlc.arg(secret_hash)::bytea);

-- name: SignInEmailCode :one
SELECT s.result::text AS result, s.customer_id::uuid AS customer_id, s.is_new::boolean AS is_new,
       coalesce(s.next_path, '/')::text AS next_path, s.has_password::boolean AS has_password
FROM commerce.sign_in_email_code(
    sqlc.arg(secret_hash)::bytea, sqlc.arg(code_hash)::bytea, sqlc.arg(token_hash)::bytea, sqlc.narg(old_hash)::bytea,
    sqlc.arg(device)::text, sqlc.narg(visit_id)::uuid) AS s;

-- name: PasswordTry :one
SELECT coalesce(p.hash, '')::text AS hash, coalesce(p.recent_tries, 0)::int AS recent_tries
FROM commerce.password_try(sqlc.arg(email)::text, sqlc.arg(network)::text) AS p;

-- name: SignInPassword :one
SELECT s.result::text AS result
FROM commerce.sign_in_password(
    sqlc.arg(email)::text, sqlc.arg(hash)::text, sqlc.arg(token_hash)::bytea, sqlc.narg(old_hash)::bytea,
    sqlc.arg(device)::text, sqlc.narg(visit_id)::uuid) AS s;

-- name: SetPassword :one
SELECT commerce.set_password(sqlc.arg(token_hash)::bytea, sqlc.arg(hash)::text)::text AS result;

-- name: SignInState :one
SELECT coalesce(bool_or(s.has_password), false)::boolean AS has_password,
       coalesce(bool_or(s.can_set_password), false)::boolean AS can_set_password
FROM commerce.shopper_sign_in_state(sqlc.arg(token_hash)::bytea) AS s;

-- name: ShopperLists :many
-- S8b-3. The Notify me lists of the signed in shopper, newest first, with today's name and address word of the
-- product or collection; a size wait (G3) reads as the piece and its size, and goes once it was answered. One no longer
-- on the store comes back with an empty slug.
SELECT j.id, j.list_kind, j.joined_at,
       coalesce(p.slug, c.slug, '')::text AS slug,
       concat_ws(', ', coalesce(p.name, c.name), nullif(v.size, ''), nullif(v.colour, ''))::text AS name
FROM commerce.list_joins j
LEFT JOIN catalog_public.variants_v3 v ON j.list_kind = 'variant' AND v.id = j.list_id
LEFT JOIN catalog_public.products_v1 p ON p.id = CASE j.list_kind WHEN 'product' THEN j.list_id WHEN 'variant' THEN v.product_id END
LEFT JOIN catalog_public.collections_v1 c ON j.list_kind = 'collection' AND c.id = j.list_id
WHERE j.customer_id = sqlc.arg(customer_id)::uuid AND (j.list_kind <> 'variant' OR j.told_at IS NULL)
ORDER BY j.joined_at DESC, j.id
LIMIT 100;

-- name: LeaveList :execrows
-- S8b-3. Takes the signed in shopper off one list. Only their own join can go.
DELETE FROM commerce.list_joins WHERE id = sqlc.arg(id)::uuid AND customer_id = sqlc.arg(customer_id)::uuid;

-- name: ShopperSizes :many
-- Phase 4, step 4b. The sizes the shopper keeps, one per kind of size chart.
SELECT kind, size FROM commerce.customer_sizes WHERE customer_id = sqlc.arg(customer_id)::uuid ORDER BY kind;

-- name: SaveShopperSize :exec
INSERT INTO commerce.customer_sizes (customer_id, kind, size)
VALUES (sqlc.arg(customer_id)::uuid, sqlc.arg(kind), sqlc.arg(size))
ON CONFLICT (customer_id, kind) DO UPDATE SET size = EXCLUDED.size, updated_at = now();

-- name: ForgetShopperSize :exec
DELETE FROM commerce.customer_sizes WHERE customer_id = sqlc.arg(customer_id)::uuid AND kind = sqlc.arg(kind);

-- name: SizeChartKinds :many
-- The kinds and rows of the size charts live products show, for the sizes a shopper can pick per kind. The
-- longest chart of a kind comes first, so its order leads and a shorter chart only adds sizes it lacks. A chart many
-- products share is read once.
SELECT d.kind, d.chart_rows FROM (
    SELECT DISTINCT chart_kind::text AS kind, chart_rows FROM catalog_public.product_fit_v1
    WHERE chart_kind IS NOT NULL AND chart_kind <> 'other'
) d
ORDER BY d.kind, jsonb_array_length(d.chart_rows) DESC, d.chart_rows::text;

-- name: SavedPieceIDs :many
-- Phase 4, step 4c. The shopper's saved pieces, newest first. The list shows only the live ones.
SELECT product_id, saved_at FROM commerce.saved_pieces WHERE customer_id = sqlc.arg(customer_id)::uuid ORDER BY saved_at DESC, product_id;

-- name: CountSavedPieces :one
-- Only live pieces count against the 200: one no longer on the store is hidden and cannot be let go of by the shopper.
SELECT count(*)::int FROM commerce.saved_pieces s
JOIN catalog_public.products_v1 p ON p.id = s.product_id
WHERE s.customer_id = sqlc.arg(customer_id)::uuid;

-- name: SavePiece :exec
INSERT INTO commerce.saved_pieces (customer_id, product_id) VALUES (sqlc.arg(customer_id)::uuid, sqlc.arg(product_id)::uuid)
ON CONFLICT (customer_id, product_id) DO NOTHING;

-- name: UnsavePiece :exec
DELETE FROM commerce.saved_pieces WHERE customer_id = sqlc.arg(customer_id)::uuid AND product_id = sqlc.arg(product_id)::uuid;

-- name: LiveProductIDBySlug :one
-- A live product's id by its web address; only a live piece can be saved.
SELECT id FROM catalog_public.products_v1 WHERE slug = sqlc.arg(slug);

-- Onboarding (O1 to O3, migration 00055): the shopper's profile beyond the name, every part optional.

-- name: ShopperName :one
-- The person's name, the one thing the welcome asks for before anything else works.
SELECT coalesce(c.full_name, '')::text AS full_name
FROM commerce.customers c WHERE c.id = sqlc.arg(id)::uuid AND c.anonymised_at IS NULL;

-- name: ShopperProfile :one
SELECT p.birth_day, p.birth_month, p.age_range, p.gender, p.picture, (p.photo IS NOT NULL)::boolean AS has_photo
FROM commerce.customer_profiles p WHERE p.customer_id = sqlc.arg(customer_id)::uuid;

-- name: SaveShopperAbout :exec
-- The About you step: the birthday (day and month), age range and gender, each empty when not given.
INSERT INTO commerce.customer_profiles (customer_id, birth_day, birth_month, age_range, gender)
VALUES (sqlc.arg(customer_id)::uuid, sqlc.narg(birth_day)::smallint, sqlc.narg(birth_month)::smallint,
        sqlc.narg(age_range)::text, sqlc.narg(gender)::text)
ON CONFLICT (customer_id) DO UPDATE
SET birth_day = EXCLUDED.birth_day, birth_month = EXCLUDED.birth_month, age_range = EXCLUDED.age_range,
    gender = EXCLUDED.gender, updated_at = now();

-- name: SaveShopperPicture :exec
-- A NORAVÉ picture, the initial, or back to Google's photo (NULL). Their own photo is forgotten then: only the
-- chosen picture is kept.
INSERT INTO commerce.customer_profiles (customer_id, picture)
VALUES (sqlc.arg(customer_id)::uuid, sqlc.narg(picture)::text)
ON CONFLICT (customer_id) DO UPDATE SET picture = EXCLUDED.picture, photo = NULL, updated_at = now();

-- name: SaveShopperPhoto :exec
-- Their own photo, already saved again from its pixels, chosen at once.
INSERT INTO commerce.customer_profiles (customer_id, picture, photo)
VALUES (sqlc.arg(customer_id)::uuid, 'upload', sqlc.arg(photo)::bytea)
ON CONFLICT (customer_id) DO UPDATE SET picture = 'upload', photo = EXCLUDED.photo, updated_at = now();

-- name: ShopperPhoto :one
SELECT p.photo::bytea AS photo FROM commerce.customer_profiles p
WHERE p.customer_id = sqlc.arg(customer_id)::uuid AND p.picture = 'upload' AND p.photo IS NOT NULL;

-- The store on a Home Screen (HS5, migration 00058): the last day it was opened as an app, for each kind of device.

-- name: SaveHomeApp :exec
INSERT INTO commerce.customer_profiles (customer_id, home_app)
VALUES (sqlc.arg(customer_id)::uuid, jsonb_build_object(sqlc.arg(system)::text, current_date))
ON CONFLICT (customer_id) DO UPDATE SET home_app = customer_profiles.home_app || EXCLUDED.home_app;

-- name: HomeAppSystems :many
-- The kinds of device it was opened on in the last 90 days. Older ones no longer count: the icon may be gone.
SELECT k::text AS system
FROM commerce.customer_profiles p, jsonb_object_keys(p.home_app) AS k
WHERE p.customer_id = sqlc.arg(customer_id)::uuid AND (p.home_app ->> k)::date > current_date - 90
ORDER BY k;
