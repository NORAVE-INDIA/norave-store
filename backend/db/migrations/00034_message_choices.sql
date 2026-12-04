-- Message choices (Phase 6, step 6a, 4 Dec 2026; account plan item 7). Your account gets a Message choices block:
-- order updates always on, new batches (contact_ok, the same switch as before) and offers (new, off until ticked).
-- Every change of a yes or no is kept in commerce.consents with the exact words the shopper was shown, where and
-- when, written in the same step as the change and only when the choice really changed. Rows name nobody: they go
-- with the person when the person is deleted and stay on an anonymised person. Mission Control reads them (its
-- default read on commerce) and shows them on the person. Plan: norave-workspace/08-strategy/tech/PHASE-6-PEOPLE-PLAN.md.

-- +goose Up
ALTER TABLE commerce.customers
    ADD COLUMN offers_ok    boolean NOT NULL DEFAULT false,
    ADD COLUMN offers_ok_at timestamptz;

CREATE TABLE commerce.consents (
    id          uuid PRIMARY KEY DEFAULT uuidv7(),
    customer_id uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    -- new_batches: every new batch (contact_ok). offers: offers (offers_ok). list: a Notify me join, a yes for that
    -- one product or collection only.
    channel     text NOT NULL CHECK (channel IN ('new_batches', 'offers', 'list')),
    yes         boolean NOT NULL,
    place       text NOT NULL CHECK (place IN ('account', 'welcome', 'notify', 'signup')),
    words       text NOT NULL CHECK (char_length(btrim(words)) BETWEEN 1 AND 1000),
    list_kind   text CHECK (list_kind IN ('product', 'collection')),
    list_id     uuid,
    at          timestamptz NOT NULL DEFAULT now(),
    -- A list yes names its product or collection; any other row names none (never half of one).
    CONSTRAINT consents_list_ref CHECK ((channel = 'list') = (list_kind IS NOT NULL AND list_id IS NOT NULL)
                                        AND (list_kind IS NULL) = (list_id IS NULL))
);
CREATE INDEX consents_customer_idx ON commerce.consents (customer_id, at DESC);
-- The Notify me and signup forms write their yes as the store; the account choices through update_shopper below.
GRANT INSERT ON commerce.consents TO store_api;
-- A record of what was agreed is only ever added to: the store cannot change or remove a row (it goes only with the
-- person, through the foreign key).
REVOKE UPDATE, DELETE, TRUNCATE ON commerce.consents FROM store_api;
GRANT INSERT ON commerce.consents TO order_owner;
GRANT SELECT (offers_ok, offers_ok_at) ON commerce.customers TO order_owner;
GRANT UPDATE (offers_ok, offers_ok_at) ON commerce.customers TO order_owner;

-- update_shopper takes the offers choice, where it was made and the words shown. Its arguments change, so the old
-- one is dropped (CREATE OR REPLACE would add a second function beside it).
DROP FUNCTION commerce.update_shopper(bytea, text, boolean);

SET ROLE order_owner;

-- +goose StatementBegin
CREATE FUNCTION commerce.update_shopper(p_token_hash bytea, p_name text, p_contact_ok boolean, p_offers_ok boolean,
                                        p_place text, p_words text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
    v_batches_before boolean;
    v_batches_after boolean;
    v_offers_before boolean;
BEGIN
    SELECT s.customer_id INTO v_customer FROM commerce.session_shopper(p_token_hash) s;
    IF v_customer IS NULL THEN
        RETURN false;
    END IF;
    -- The yes to every new batch as the account page and Mission Control's list read it: a guest kept with
    -- contact_ok only for a list they joined has not said it.
    SELECT (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL))),
           c.offers_ok
    INTO v_batches_before, v_offers_before
    FROM commerce.customers c WHERE c.id = v_customer FOR UPDATE;
    IF p_contact_ok IS FALSE THEN
        UPDATE commerce.list_joins j SET told_ok = true
        FROM commerce.customers c
        WHERE c.id = v_customer AND c.contact_ok AND j.customer_id = v_customer AND NOT j.told_ok;
    END IF;
    UPDATE commerce.customers c
    SET full_name     = coalesce(left(nullif(btrim(p_name), ''), 80), c.full_name),
        contact_ok    = coalesce(p_contact_ok, c.contact_ok),
        contact_ok_at = CASE WHEN (p_contact_ok IS NOT NULL AND p_contact_ok IS DISTINCT FROM c.contact_ok)
                               OR (p_contact_ok IS TRUE AND c.contact_ok_at IS NULL)
                             THEN now() ELSE c.contact_ok_at END,
        offers_ok     = coalesce(p_offers_ok, c.offers_ok),
        offers_ok_at  = CASE WHEN p_offers_ok IS NOT NULL AND p_offers_ok IS DISTINCT FROM c.offers_ok
                             THEN now() ELSE c.offers_ok_at END
    WHERE c.id = v_customer
    RETURNING (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL)))
    INTO v_batches_after;
    -- A record only when the choice really changed, with the words the shopper was shown.
    IF p_contact_ok IS NOT NULL AND v_batches_after IS DISTINCT FROM v_batches_before THEN
        INSERT INTO commerce.consents (customer_id, channel, yes, place, words)
        VALUES (v_customer, 'new_batches', v_batches_after, p_place, p_words);
    END IF;
    IF p_offers_ok IS NOT NULL AND p_offers_ok IS DISTINCT FROM v_offers_before THEN
        INSERT INTO commerce.consents (customer_id, channel, yes, place, words)
        VALUES (v_customer, 'offers', p_offers_ok, p_place, p_words);
    END IF;
    RETURN true;
END;
$$;
-- +goose StatementEnd

-- As the owner: only the owner can take back the run right every new function gives everyone.
REVOKE ALL ON FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text) TO store_api;

-- delete_shopper as in 00033, and an anonymised person's offers yes ends too (their batches yes already did), so no
-- later offers send can reach them.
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
        RETURN 'anonymised';
    END IF;
    DELETE FROM commerce.customers c WHERE c.id = v_customer;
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
        UPDATE commerce.customers c
        SET email = ('anonymised-' || c.id::text || '@deleted.invalid')::public.citext,
            full_name = NULL, phone = NULL, photo_url = NULL, first_visit_id = NULL,
            contact_ok = false, contact_ok_at = now(), anonymised_at = now()
        WHERE c.id = v_customer;
        RETURN 'anonymised';
    END IF;
    DELETE FROM commerce.customers c WHERE c.id = v_customer;
    RETURN 'deleted';
END;
$$;
-- +goose StatementEnd

RESET ROLE;

DROP FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text);

SET ROLE order_owner;

-- +goose StatementBegin
CREATE FUNCTION commerce.update_shopper(p_token_hash bytea, p_name text, p_contact_ok boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
BEGIN
    SELECT s.customer_id INTO v_customer FROM commerce.session_shopper(p_token_hash) s;
    IF v_customer IS NULL THEN
        RETURN false;
    END IF;
    IF p_contact_ok IS FALSE THEN
        UPDATE commerce.list_joins j SET told_ok = true
        FROM commerce.customers c
        WHERE c.id = v_customer AND c.contact_ok AND j.customer_id = v_customer AND NOT j.told_ok;
    END IF;
    UPDATE commerce.customers c
    SET full_name     = coalesce(left(nullif(btrim(p_name), ''), 80), c.full_name),
        contact_ok    = coalesce(p_contact_ok, c.contact_ok),
        contact_ok_at = CASE WHEN (p_contact_ok IS NOT NULL AND p_contact_ok IS DISTINCT FROM c.contact_ok)
                               OR (p_contact_ok IS TRUE AND c.contact_ok_at IS NULL)
                             THEN now() ELSE c.contact_ok_at END
    WHERE c.id = v_customer;
    RETURN true;
END;
$$;
-- +goose StatementEnd

-- As the owner: only the owner can take back the run right every new function gives everyone.
REVOKE ALL ON FUNCTION commerce.update_shopper(bytea, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.update_shopper(bytea, text, boolean) TO store_api;

RESET ROLE;

REVOKE UPDATE (offers_ok, offers_ok_at) ON commerce.customers FROM order_owner;
REVOKE SELECT (offers_ok, offers_ok_at) ON commerce.customers FROM order_owner;
REVOKE INSERT ON commerce.consents FROM order_owner;
DROP TABLE commerce.consents;
ALTER TABLE commerce.customers
    DROP COLUMN offers_ok_at,
    DROP COLUMN offers_ok;
