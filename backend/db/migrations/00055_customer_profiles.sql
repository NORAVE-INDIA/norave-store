-- Shopper profiles (onboarding, steps O1 to O3, 18 Dec 2026). What a shopper may tell us about themselves beyond the
-- name, every part optional: the birthday as day and month only, an age range from 18 up, a gender, and the picture
-- they chose (a NORAVÉ picture, their own photo, or their initial; none chosen means Google's photo or the initial).
-- No full date of birth is kept (DPDP: only what has a purpose, and nothing that shows a child's age). Their own photo
-- is a small square JPEG the store saved again from its pixels. Deleting the account removes the row: through the
-- foreign key for a person without orders, and in delete_shopper for a person with orders (anonymised instead).
-- Plan: norave-workspace/08-strategy/tech/ONBOARDING-PLAN.md.

-- +goose Up
CREATE TABLE commerce.customer_profiles (
    customer_id uuid PRIMARY KEY REFERENCES commerce.customers (id) ON DELETE CASCADE,
    birth_day   smallint CHECK (birth_day BETWEEN 1 AND 31),
    birth_month smallint CHECK (birth_month BETWEEN 1 AND 12),
    age_range   text CHECK (age_range IN ('18-24', '25-34', '35-44', '45-54', '55+')),
    gender      text CHECK (gender IN ('woman', 'man', 'another', 'rather_not_say')),
    picture     text CHECK (picture IN ('upload', 'initial') OR picture ~ '^set:[a-z0-9-]{1,40}$'),
    photo       bytea CHECK (octet_length(photo) BETWEEN 100 AND 184320),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    -- A birthday is a day and a month together, and a day that month has (29 February allowed).
    CHECK ((birth_day IS NULL) = (birth_month IS NULL)),
    CHECK (birth_day IS NULL OR birth_day <= CASE WHEN birth_month = 2 THEN 29 WHEN birth_month IN (4, 6, 9, 11) THEN 30 ELSE 31 END),
    -- Their own photo is chosen only while one is kept.
    CHECK (picture IS DISTINCT FROM 'upload' OR photo IS NOT NULL)
);
-- Mission Control shows these on the person sheet and never changes them: only the shopper does.
REVOKE INSERT, UPDATE, DELETE ON commerce.customer_profiles FROM mc_api;
-- Anonymising a person with orders removes the row directly instead of through the cascade.
GRANT SELECT (customer_id), DELETE ON commerce.customer_profiles TO order_owner;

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
        DELETE FROM commerce.review_writes w WHERE w.customer_id = v_customer;
        DELETE FROM commerce.customer_profiles p WHERE p.customer_id = v_customer;
        UPDATE commerce.customers c
        SET email = ('anonymised-' || c.id::text || '@deleted.invalid')::public.citext,
            full_name = NULL, phone = NULL, photo_url = NULL, first_visit_id = NULL,
            contact_ok = false, contact_ok_at = now(), offers_ok = false, offers_ok_at = now(),
            reviews_ok = false, reviews_ok_at = now(), anonymised_at = now()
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
        DELETE FROM commerce.review_writes w WHERE w.customer_id = v_customer;
        UPDATE commerce.customers c
        SET email = ('anonymised-' || c.id::text || '@deleted.invalid')::public.citext,
            full_name = NULL, phone = NULL, photo_url = NULL, first_visit_id = NULL,
            contact_ok = false, contact_ok_at = now(), offers_ok = false, offers_ok_at = now(),
            reviews_ok = false, reviews_ok_at = now(), anonymised_at = now()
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

DROP TABLE commerce.customer_profiles;
