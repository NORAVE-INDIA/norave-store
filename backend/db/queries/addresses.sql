-- S9a Saved addresses. The store's login cannot read the table: every call goes through the shopper's own session.

-- name: ShopperAddresses :many
SELECT a.id::uuid AS id, a.full_name::text AS full_name, a.phone::text AS phone, a.line1::text AS line1,
       coalesce(a.line2, '')::text AS line2, coalesce(a.landmark, '')::text AS landmark, a.city::text AS city, a.state_code::text AS state_code,
       a.pincode::text AS pincode, coalesce(a.note, '')::text AS note, coalesce(a.gstin, '')::text AS gstin, a.is_default::boolean AS is_default,
       a.last_used_at::timestamptz AS last_used_at
FROM commerce.shopper_addresses(sqlc.arg(token_hash)::bytea) AS a;

-- name: AddressSave :one
SELECT commerce.address_save(sqlc.arg(token_hash)::bytea, sqlc.narg(id)::uuid, sqlc.arg(full_name)::text,
    sqlc.arg(phone)::text, sqlc.arg(line1)::text, sqlc.narg(line2)::text, sqlc.narg(landmark)::text,
    sqlc.arg(city)::text, sqlc.arg(state_code)::text, sqlc.arg(pincode)::text, sqlc.narg(note)::text,
    sqlc.narg(gstin)::text, sqlc.arg(make_default)::boolean)::uuid AS id;

-- name: AddressDelete :one
SELECT commerce.address_delete(sqlc.arg(token_hash)::bytea, sqlc.arg(id)::uuid)::boolean AS removed;

-- name: AddressUsed :one
SELECT commerce.address_used(sqlc.arg(token_hash)::bytea, sqlc.arg(id)::uuid)::boolean AS used;
