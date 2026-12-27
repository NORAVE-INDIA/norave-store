-- Ask us a question (G4, 27 Dec 2026): a visitor asks from the contact page with a name and an email, no order and no
-- account needed. It is a ticket like any other, numbered and answered in Mission Control's Complaints, with every
-- reply by email. Plan: norave-workspace/08-strategy/tech/SHOPPER-GAPS-PLAN.md.

-- +goose Up
ALTER TABLE commerce.order_tickets ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE commerce.order_tickets
    ADD COLUMN name  text NOT NULL DEFAULT '' CHECK (char_length(name) <= 100),
    ADD COLUMN email public.citext CHECK (char_length(email::text) BETWEEN 3 AND 254);
ALTER TABLE commerce.order_tickets DROP CONSTRAINT order_tickets_topic_check;
ALTER TABLE commerce.order_tickets ADD CONSTRAINT order_tickets_topic_check
    CHECK (topic IN ('not_arrived', 'damaged', 'size', 'cancel_change', 'other', 'question'));
-- A question has a name and an email and no order; every other ticket is the other way round.
ALTER TABLE commerce.order_tickets ADD CONSTRAINT order_tickets_about_check
    CHECK (CASE WHEN topic = 'question' THEN order_id IS NULL AND email IS NOT NULL AND name <> ''
                ELSE order_id IS NOT NULL AND email IS NULL AND name = '' END);
-- The daily limit for one email, a person's questions in Mission Control, and deleting an account.
CREATE INDEX order_tickets_email_idx ON commerce.order_tickets (email, opened_at DESC) WHERE order_id IS NULL;

GRANT SELECT (id, order_id, email), DELETE ON commerce.order_tickets TO order_owner;
GRANT SELECT (ticket_id), DELETE ON commerce.ticket_messages TO order_owner;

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
    -- Questions asked on the contact page (G4) belong to the person, not to an order, so they go with the account.
    DELETE FROM commerce.ticket_messages m USING commerce.order_tickets t
    WHERE m.ticket_id = t.id AND t.order_id IS NULL AND t.email OPERATOR(public.=) btrim(p_email)::public.citext;
    DELETE FROM commerce.order_tickets t WHERE t.order_id IS NULL AND t.email OPERATOR(public.=) btrim(p_email)::public.citext;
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
REVOKE SELECT (ticket_id), DELETE ON commerce.ticket_messages FROM order_owner;
REVOKE SELECT (id, order_id, email), DELETE ON commerce.order_tickets FROM order_owner;
-- Questions cannot be kept without an order.
DELETE FROM commerce.ticket_messages WHERE ticket_id IN (SELECT id FROM commerce.order_tickets WHERE order_id IS NULL);
DELETE FROM commerce.order_tickets WHERE order_id IS NULL;
DROP INDEX commerce.order_tickets_email_idx;
ALTER TABLE commerce.order_tickets DROP CONSTRAINT order_tickets_about_check;
ALTER TABLE commerce.order_tickets DROP CONSTRAINT order_tickets_topic_check;
ALTER TABLE commerce.order_tickets ADD CONSTRAINT order_tickets_topic_check
    CHECK (topic IN ('not_arrived', 'damaged', 'size', 'cancel_change', 'other'));
ALTER TABLE commerce.order_tickets DROP COLUMN email, DROP COLUMN name;
ALTER TABLE commerce.order_tickets ALTER COLUMN order_id SET NOT NULL;
