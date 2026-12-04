-- Redeem codes on the store (Phase 7, step 7b1). Codes are Mission Control's; their uses are this store's orders.

-- name: CodeByText :one
SELECT id::text AS id, code, kind, value, applies_to, min_order_paise, max_uses, max_per_person, starts_at, ends_at, first_order_only
FROM catalog_public.discount_codes_v1
WHERE code = sqlc.arg(code)::text;

-- name: CodeTargets :many
SELECT product_id::text AS product_id, COALESCE(variant_id::text, '')::text AS variant_id
FROM catalog_public.discount_code_targets_v1
WHERE code_id = sqlc.arg(code_id)::uuid;

-- name: LockCode :exec
-- One Pay or payment at a time per code, for the rest of the transaction, so the last use is never taken twice.
SELECT pg_advisory_xact_lock(hashtextextended('code:' || sqlc.arg(code_id)::text, 0));

-- name: CodeUses :one
-- A code's uses: its orders that are paid and not cancelled, returned or refunded, and those waiting for payment
-- while their hold lasts. Leaving one order out (except_order) counts the others, for the check when it is paid.
SELECT count(*)::int AS total, count(*) FILTER (WHERE o.customer_id = sqlc.arg(customer_id)::uuid)::int AS mine
FROM commerce.orders o
WHERE o.code_id = sqlc.arg(code_id)::uuid
  AND o.id IS DISTINCT FROM sqlc.narg(except_order)::uuid
  AND (o.status IN ('paid', 'packed', 'shipped', 'delivered')
       OR (o.status = 'pending_payment' AND o.hold_expires_at > now()));

-- name: OrderedBefore :one
-- First order only: an order of this person that was paid, whatever came of it after, other than this one.
SELECT EXISTS (SELECT 1 FROM commerce.orders o
               WHERE o.customer_id = sqlc.arg(customer_id)::uuid AND o.status NOT IN ('pending_payment', 'cancelled')
                 AND o.id IS DISTINCT FROM sqlc.narg(except_order)::uuid) AS ordered;

-- name: OwnPendingWithCode :many
-- The shopper's own unpaid checkouts with this code, let go before a new Pay so a second try is never refused.
SELECT id FROM commerce.orders
WHERE customer_id = sqlc.arg(customer_id)::uuid AND code_id = sqlc.arg(code_id)::uuid AND status = 'pending_payment';

-- name: OrderCode :one
SELECT code_id, COALESCE(code, '')::text AS code, customer_id FROM commerce.orders WHERE id = sqlc.arg(id)::uuid;

-- name: CodeByID :one
-- The code an order was made with, if it is still on: its limits are checked again when the order is paid.
SELECT id::text AS id, code, kind, value, applies_to, min_order_paise, max_uses, max_per_person, starts_at, ends_at, first_order_only
FROM catalog_public.discount_codes_v1
WHERE id = sqlc.arg(id)::uuid;
