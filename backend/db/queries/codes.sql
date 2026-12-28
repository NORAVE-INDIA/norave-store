-- Redeem codes on the store (Phase 7, step 7b1). Codes are Mission Control's; their uses are this store's orders.

-- name: CodeByText :one
SELECT id::text AS id, code, kind, value, applies_to, min_order_paise, max_uses, max_per_person, starts_at, ends_at, first_order_only, for_customer_id
FROM catalog_public.discount_codes_v1
WHERE code = sqlc.arg(code)::text;

-- name: CodeTargets :many
-- With each product's own saving on a code with one on each ('' and 0 on every other code).
SELECT code_id::text AS code_id, product_id::text AS product_id, COALESCE(variant_id::text, '')::text AS variant_id,
       COALESCE(kind, '')::text AS kind, COALESCE(value, 0)::bigint AS value
FROM catalog_public.discount_code_targets_v1
WHERE code_id = ANY(sqlc.arg(code_ids)::uuid[]);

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
SELECT id::text AS id, code, kind, value, applies_to, min_order_paise, max_uses, max_per_person, starts_at, ends_at, first_order_only, for_customer_id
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
JOIN catalog_public.variants_v3 v ON v.product_id = p.id
WHERE p.slug = sqlc.arg(slug)::text
LIMIT 60;

-- name: CodesKeptFor :many
-- Codes Mission Control keeps for this shopper alone, on, not ended and still theirs to use (the paid uses CodeUses
-- counts, and first order only once they have ordered, as OrderedBefore), the soonest to end first; Your codes lists them.
-- A code with its own saving on each product also lists each one, by name, with its kind and value.
SELECT c.code::text AS code, c.kind::text AS kind, c.value::int AS value, c.min_order_paise::bigint AS min_order_paise,
       c.starts_at, c.ends_at,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('name', p.name, 'kind', t.kind, 'value', t.value) ORDER BY lower(p.name))
                 FROM catalog_public.discount_code_targets_v1 t
                 JOIN catalog_public.products_v1 p ON p.id = t.product_id
                 WHERE c.applies_to = 'each' AND t.code_id = c.id AND t.kind IS NOT NULL), '[]'::jsonb)::jsonb AS each
FROM catalog_public.discount_codes_v1 c
CROSS JOIN LATERAL (
  SELECT count(*) FILTER (WHERE o.status IN ('paid', 'packed', 'shipped', 'delivered'))::int AS total,
         count(*) FILTER (WHERE o.customer_id = sqlc.arg(customer_id)::uuid AND o.status IN ('paid', 'packed', 'shipped', 'delivered'))::int AS mine
  FROM commerce.orders o WHERE o.code_id = c.id) u
WHERE c.for_customer_id = sqlc.arg(customer_id)::uuid AND (c.ends_at IS NULL OR c.ends_at > now())
  AND u.mine < c.max_per_person AND (c.max_uses IS NULL OR u.total < c.max_uses)
  AND NOT (c.first_order_only AND EXISTS (SELECT 1 FROM commerce.orders o
           WHERE o.customer_id = sqlc.arg(customer_id)::uuid AND o.status NOT IN ('pending_payment', 'cancelled')))
ORDER BY c.ends_at NULLS LAST, c.code
LIMIT 20;

-- name: CodesOffered :many
-- Codes the bag shows by itself (owner, 27 Dec 2026): the ones Mission Control shows to everyone, and the ones it keeps
-- for this shopper, running now and still theirs to use, counted as CodeUses and OrderedBefore count them. A guest
-- (no customer_id) sees the first order ones too; signing in takes them away from someone who has ordered.
SELECT c.id::text AS id, c.code, c.kind, c.value, c.applies_to, c.min_order_paise, c.max_uses, c.max_per_person, c.starts_at, c.ends_at,
       c.first_order_only, c.for_customer_id
FROM catalog_public.discount_codes_v1 c
CROSS JOIN LATERAL (
  SELECT count(*) FILTER (WHERE o.status IN ('paid', 'packed', 'shipped', 'delivered')
                             OR (o.status = 'pending_payment' AND o.hold_expires_at > now()
                                 AND o.customer_id IS DISTINCT FROM sqlc.narg(customer_id)::uuid))::int AS total,
         count(*) FILTER (WHERE o.customer_id = sqlc.narg(customer_id)::uuid AND o.status IN ('paid', 'packed', 'shipped', 'delivered'))::int AS mine
  FROM commerce.orders o WHERE o.code_id = c.id) u
WHERE (c.offered OR c.for_customer_id = sqlc.narg(customer_id)::uuid)
  AND (c.starts_at IS NULL OR c.starts_at <= now()) AND (c.ends_at IS NULL OR c.ends_at > now())
  AND (c.max_uses IS NULL OR u.total < c.max_uses) AND u.mine < c.max_per_person
  AND NOT (c.first_order_only AND EXISTS (SELECT 1 FROM commerce.orders o
           WHERE o.customer_id = sqlc.narg(customer_id)::uuid AND o.status NOT IN ('pending_payment', 'cancelled')))
ORDER BY c.ends_at NULLS LAST, c.code
LIMIT 20;
