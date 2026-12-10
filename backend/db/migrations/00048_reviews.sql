-- Reviews and buyer photos (Phase 8, step 8a, 10 Dec 2026; account plan item 8). The buyer of a delivered piece they
-- kept writes one review per order line: stars, words and up to 3 photos. Nothing shows until Mission Control approves
-- it (8b, through the store's signed team call); it is never edited by the team, only shown, shown without its
-- photos, hidden for a reason the buyer reads, or answered once. A change by the buyer waits again. Mission Control
-- reads these rows (its default read on commerce). Removed with the account: through the foreign key for a person
-- without orders (who has no reviews), and in delete_shopper for a person with orders.
-- Plan: norave-workspace/08-strategy/tech/PHASE-8-REVIEWS-PLAN.md.

-- +goose Up
CREATE TABLE commerce.reviews (
    id            uuid PRIMARY KEY DEFAULT uuidv7(),
    order_line_id uuid NOT NULL UNIQUE REFERENCES commerce.order_lines (id),
    order_id      uuid NOT NULL REFERENCES commerce.orders (id),
    customer_id   uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    product_id    uuid NOT NULL,
    stars         smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
    body          text NOT NULL CHECK (char_length(body) BETWEEN 20 AND 1000),
    -- waiting: for the team. shown: on the product page. hidden: taken off for a reason from the published rules.
    state         text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'shown', 'hidden')),
    hide_reason   text NOT NULL DEFAULT '' CHECK (hide_reason IN ('', 'abuse', 'personal', 'off_topic', 'advertising')),
    -- false when the team approved the words without the photos.
    photos_shown  boolean NOT NULL DEFAULT true,
    -- NORAVÉ's one answer, shown under the review.
    reply         text NOT NULL DEFAULT '' CHECK (char_length(reply) <= 600),
    replied_at    timestamptz,
    written_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    decided_at    timestamptz,
    decided_by    text NOT NULL DEFAULT '' CHECK (char_length(decided_by) <= 120),
    CHECK ((state = 'hidden') = (hide_reason <> '')),
    CHECK ((reply = '') = (replied_at IS NULL))
);
-- The product page: shown reviews, newest first.
CREATE INDEX reviews_product_idx ON commerce.reviews (product_id, written_at DESC) WHERE state = 'shown';
-- Mission Control's tabs, the oldest waiting first.
CREATE INDEX reviews_state_idx ON commerce.reviews (state, updated_at);
-- The order page, a person's reviews, the hourly write limit and the account delete.
CREATE INDEX reviews_order_idx ON commerce.reviews (order_id);
CREATE INDEX reviews_customer_idx ON commerce.reviews (customer_id, updated_at DESC);

-- Photos the buyer chose to share: up to 3, made smaller in the browser and saved again on the server as a plain
-- JPEG (nothing hidden in the file is kept). Shown only while their review is shown with photos.
CREATE TABLE commerce.review_photos (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    review_id  uuid NOT NULL REFERENCES commerce.reviews (id) ON DELETE CASCADE,
    position   smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
    image      bytea NOT NULL CHECK (octet_length(image) BETWEEN 100 AND 184320),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (review_id, position)
);
REVOKE UPDATE ON commerce.review_photos FROM store_api;

-- Anonymising a person with orders removes their reviews (and through the cascade their photos) directly.
GRANT SELECT (id, customer_id), DELETE ON commerce.reviews TO order_owner;
GRANT SELECT (review_id), DELETE ON commerce.review_photos TO order_owner;

-- delete_shopper is owned by order_owner, so it is replaced as order_owner.
SET ROLE order_owner;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.delete_shopper(p_token_hash bytea, p_email text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
BEGIN
    SELECT s.customer_id INTO v_customer FROM commerce.session_shopper(p_token_hash) s;
    IF v_customer IS NULL THEN
        RETURN 'not_signed_in';
    END IF;
    IF p_email IS NULL OR NOT EXISTS (SELECT 1 FROM commerce.customers c WHERE c.id = v_customer
                                      AND c.email OPERATOR(public.=) btrim(p_email)::public.citext) THEN
        RETURN 'wrong_email';
    END IF;
    IF EXISTS (SELECT 1 FROM commerce.orders o WHERE o.customer_id = v_customer) THEN
        -- Orders are kept for GST (72 months), so a person with orders is anonymised instead: everything that
        -- names or reaches them is removed, and the orders keep only their own copy of the delivery address.
        DELETE FROM commerce.addresses a WHERE a.customer_id = v_customer;
        DELETE FROM commerce.shopper_sessions s WHERE s.customer_id = v_customer;
        DELETE FROM commerce.customer_identities i WHERE i.customer_id = v_customer;
        DELETE FROM commerce.customer_passwords p WHERE p.customer_id = v_customer;
        DELETE FROM commerce.sign_ins s WHERE s.customer_id = v_customer;
        DELETE FROM commerce.list_joins j WHERE j.customer_id = v_customer;
        DELETE FROM commerce.customer_tokens t WHERE t.customer_id = v_customer;
        DELETE FROM commerce.customer_visitors v WHERE v.customer_id = v_customer;
        DELETE FROM commerce.bags b WHERE b.customer_id = v_customer;
        DELETE FROM commerce.customer_sizes z WHERE z.customer_id = v_customer;
        DELETE FROM commerce.saved_pieces w WHERE w.customer_id = v_customer;
        DELETE FROM commerce.reviews r WHERE r.customer_id = v_customer;
        UPDATE commerce.customers c
        SET email = ('anonymised-' || c.id::text || '@deleted.invalid')::public.citext,
            full_name = NULL, phone = NULL, photo_url = NULL, first_visit_id = NULL,
            contact_ok = false, contact_ok_at = now(), offers_ok = false, offers_ok_at = now(), anonymised_at = now()
        WHERE c.id = v_customer;
        INSERT INTO commerce.forget_requests (outcome) VALUES ('anonymised');
        RETURN 'anonymised';
    END IF;
    DELETE FROM commerce.customers c WHERE c.id = v_customer;
    INSERT INTO commerce.forget_requests (outcome) VALUES ('deleted');
    RETURN 'deleted';
END;
$$;
-- +goose StatementEnd

RESET ROLE;

-- +goose Down
SET ROLE order_owner;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.delete_shopper(p_token_hash bytea, p_email text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
BEGIN
    SELECT s.customer_id INTO v_customer FROM commerce.session_shopper(p_token_hash) s;
    IF v_customer IS NULL THEN
        RETURN 'not_signed_in';
    END IF;
    IF p_email IS NULL OR NOT EXISTS (SELECT 1 FROM commerce.customers c WHERE c.id = v_customer
                                      AND c.email OPERATOR(public.=) btrim(p_email)::public.citext) THEN
        RETURN 'wrong_email';
    END IF;
    IF EXISTS (SELECT 1 FROM commerce.orders o WHERE o.customer_id = v_customer) THEN
        DELETE FROM commerce.addresses a WHERE a.customer_id = v_customer;
        DELETE FROM commerce.shopper_sessions s WHERE s.customer_id = v_customer;
        DELETE FROM commerce.customer_identities i WHERE i.customer_id = v_customer;
        DELETE FROM commerce.customer_passwords p WHERE p.customer_id = v_customer;
        DELETE FROM commerce.sign_ins s WHERE s.customer_id = v_customer;
        DELETE FROM commerce.list_joins j WHERE j.customer_id = v_customer;
        DELETE FROM commerce.customer_tokens t WHERE t.customer_id = v_customer;
        DELETE FROM commerce.customer_visitors v WHERE v.customer_id = v_customer;
        DELETE FROM commerce.bags b WHERE b.customer_id = v_customer;
        DELETE FROM commerce.customer_sizes z WHERE z.customer_id = v_customer;
        DELETE FROM commerce.saved_pieces w WHERE w.customer_id = v_customer;
        UPDATE commerce.customers c
        SET email = ('anonymised-' || c.id::text || '@deleted.invalid')::public.citext,
            full_name = NULL, phone = NULL, photo_url = NULL, first_visit_id = NULL,
            contact_ok = false, contact_ok_at = now(), offers_ok = false, offers_ok_at = now(), anonymised_at = now()
        WHERE c.id = v_customer;
        INSERT INTO commerce.forget_requests (outcome) VALUES ('anonymised');
        RETURN 'anonymised';
    END IF;
    DELETE FROM commerce.customers c WHERE c.id = v_customer;
    INSERT INTO commerce.forget_requests (outcome) VALUES ('deleted');
    RETURN 'deleted';
END;
$$;
-- +goose StatementEnd

RESET ROLE;

DROP TABLE commerce.review_photos;
DROP TABLE commerce.reviews;
