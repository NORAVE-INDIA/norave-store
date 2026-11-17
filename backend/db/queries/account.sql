-- S8b shopper accounts. Sessions, Google sign ins and sign in flows are reached only through the guarded functions
-- of migration 00008; these queries only call them, and read the person a session belongs to.

-- name: PutAuthFlow :exec
SELECT commerce.auth_flow_put(
    sqlc.arg(secret_hash)::bytea, sqlc.arg(state)::text, sqlc.arg(nonce)::text, sqlc.arg(verifier)::text,
    sqlc.arg(next_path)::text, sqlc.arg(fresh)::boolean);

-- name: TakeAuthFlow :one
SELECT f.state::text AS state, f.nonce::text AS nonce, f.verifier::text AS verifier,
       f.next_path::text AS next_path, f.fresh::boolean AS fresh
FROM commerce.auth_flow_take(sqlc.arg(secret_hash)::bytea) AS f;

-- name: SignInGoogle :one
SELECT s.customer_id::uuid AS customer_id, s.is_new::boolean AS is_new, s.linked::boolean AS linked
FROM commerce.sign_in_google(
    sqlc.arg(subject)::text, sqlc.arg(email)::text, sqlc.arg(name)::text, sqlc.arg(token_hash)::bytea,
    sqlc.narg(old_hash)::bytea, sqlc.arg(device)::text, sqlc.narg(visit_id)::uuid, sqlc.arg(fresh)::boolean) AS s;

-- name: SessionShopper :one
SELECT s.customer_id::uuid AS customer_id, s.session_id::uuid AS session_id, s.fresh_at::timestamptz AS fresh_at
FROM commerce.session_shopper(sqlc.arg(token_hash)::bytea) AS s;

-- name: ShopperDevices :many
SELECT d.id::uuid AS id, d.device::text AS device, d.created_at::timestamptz AS created_at,
       d.last_seen_at::timestamptz AS last_seen_at, d.current::boolean AS current
FROM commerce.shopper_devices(sqlc.arg(token_hash)::bytea) AS d;

-- name: SignOut :one
SELECT commerce.sign_out(sqlc.arg(token_hash)::bytea, sqlc.narg(session_id)::uuid, sqlc.arg(all_devices)::boolean)::int AS ended;

-- name: UpdateShopper :one
SELECT commerce.update_shopper(sqlc.arg(token_hash)::bytea, sqlc.narg(name)::text, sqlc.narg(contact_ok)::boolean)::boolean AS updated;

-- name: DeleteShopper :one
SELECT commerce.delete_shopper(sqlc.arg(token_hash)::bytea)::text AS result;

-- name: ClearEndedSignIns :one
SELECT commerce.clear_ended_sign_ins()::int AS cleared;

-- name: GetShopper :one
-- The person behind a session (found through SessionShopper first), for the account page.
SELECT c.id, coalesce(c.full_name, '')::text AS name, coalesce(c.email::text, '')::text AS email,
       c.contact_ok, c.signed_up_at
FROM commerce.customers c
WHERE c.id = sqlc.arg(id)::uuid AND c.anonymised_at IS NULL;
