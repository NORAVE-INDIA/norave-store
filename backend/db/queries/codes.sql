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
-- A code's uses: its orders that are paid and not cancelled, returned or refunded, and (unless paid_only) other
-- shoppers' checkouts waiting for payment while their hold lasts. The shopper's own unpaid tries never count against
-- them, so trying again is never refused; mine counts only their paid orders. Leaving one order out (except_order)
-- counts the others, for the check when it is paid, which counts paid orders only: an unpaid one has no claim yet.
SELECT count(*) FILTER (WHERE o.status IN ('paid', 'packed', 'shipped', 'delivered')
                          OR (NOT sqlc.arg(paid_only)::bool AND o.status = 'pending_payment' AND o.hold_expires_at > now()
                              AND o.customer_id IS DISTINCT FROM sqlc.arg(customer_id)::uuid))::int AS total,
       count(*) FILTER (WHERE o.customer_id = sqlc.arg(customer_id)::uuid
                          AND o.status IN ('paid', 'packed', 'shipped', 'delivered'))::int AS mine
FROM commerce.orders o
WHERE o.code_id = sqlc.arg(code_id)::uuid
  AND o.id IS DISTINCT FROM sqlc.narg(except_order)::uuid;

-- name: OrderedBefore :one
-- First order only: an order of this person that was paid, whatever came of it after, other than this one.
SELECT EXISTS (SELECT 1 FROM commerce.orders o
               WHERE o.customer_id = sqlc.arg(customer_id)::uuid AND o.status NOT IN ('pending_payment', 'cancelled')
                 AND o.id IS DISTINCT FROM sqlc.narg(except_order)::uuid) AS ordered;

-- name: OrderCode :one
SELECT code_id, COALESCE(code, '')::text AS code, customer_id FROM commerce.orders WHERE id = sqlc.arg(id)::uuid;

-- name: CodeByID :one
-- The code an order was made with, if it is still on: its limits are checked again when the order is paid.
SELECT id::text AS id, code, kind, value, applies_to, min_order_paise, max_uses, max_per_person, starts_at, ends_at, first_order_only
FROM catalog_public.discount_codes_v1
WHERE id = sqlc.arg(id)::uuid;

-- name: TakeCodeTry :one
-- One try for this network under its day's cap, taken under a lock on the network: its id, or 0 once the day is used.
SELECT coalesce(commerce.take_code_try(sqlc.arg(network)::text, sqlc.arg(cap)::int), 0)::bigint AS id;

-- name: GiveBackCodeTry :exec
-- A code that exists costs no try.
DELETE FROM commerce.code_tries WHERE id = sqlc.arg(id)::bigint;

-- name: PruneCodeTries :execrows
-- The hourly job: tries older than two days are no longer needed for the cap.
DELETE FROM commerce.code_tries WHERE at < now() - interval '2 days';

-- name: PieceSizes :many
-- A product's sizes and prices by its page name, for the code's price on the product page (7b2).
SELECT p.id::text AS product_id, v.id::text AS variant_id, coalesce(v.price_paise, 0)::bigint AS price_paise
FROM catalog_public.products_v1 p
JOIN catalog_public.variants_v2 v ON v.product_id = p.id
WHERE p.slug = sqlc.arg(slug)::text
LIMIT 60;
