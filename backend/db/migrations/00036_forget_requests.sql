-- A customer asked to be forgotten (Phase 6, step 6c, 4 Dec 2026). When a shopper deletes their account, a row is
-- kept here with only the time and how it ended (deleted, or anonymised because orders stay for GST), so Mission
-- Control's Blinking Dot "A customer asked to be forgotten" reaches owners and admins. It names nobody: no person,
-- email or number. Mission Control reads it (its default read on commerce). Plan:
-- norave-workspace/08-strategy/tech/PHASE-6-PEOPLE-PLAN.md.

-- +goose Up
CREATE TABLE commerce.forget_requests (
    id      uuid PRIMARY KEY DEFAULT uuidv7(),
    outcome text NOT NULL CHECK (outcome IN ('deleted', 'anonymised')),
    at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX forget_requests_at_idx ON commerce.forget_requests (at DESC);
-- Written only by delete_shopper; the store cannot change the record.
REVOKE ALL ON commerce.forget_requests FROM store_api;
GRANT INSERT ON commerce.forget_requests TO order_owner;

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
        RETURN 'anonymised';
    END IF;
    DELETE FROM commerce.customers c WHERE c.id = v_customer;
    RETURN 'deleted';
END;
$$;
-- +goose StatementEnd

RESET ROLE;

DROP TABLE commerce.forget_requests;
