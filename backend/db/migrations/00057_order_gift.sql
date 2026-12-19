-- A gift (U7, 19 Dec 2026): the shopper marks an order as a gift in checkout's Pay step, with a note of up to 200
-- letters that Mission Control prints on a NORAVÉ card; the parcel carries no prices. A note is kept only on a gift.
-- Deleting the account clears the note (delete_shopper), as the invoice never needs it.

-- +goose Up
ALTER TABLE commerce.orders
    ADD COLUMN gift boolean NOT NULL DEFAULT false,
    ADD COLUMN gift_note text NOT NULL DEFAULT '' CONSTRAINT orders_gift_note_check CHECK (char_length(gift_note) <= 200 AND (gift OR gift_note = ''));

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
        -- A gift note names people and says personal things; the invoice never needs it (U7).
        UPDATE commerce.orders o SET gift_note = '' WHERE o.customer_id = v_customer AND o.gift_note <> '';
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

ALTER TABLE commerce.orders DROP COLUMN gift_note, DROP COLUMN gift;
