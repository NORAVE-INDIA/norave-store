-- Review requests (Phase 8, step 8d, 10 Dec 2026). Mission Control's journey "Asks for a review" emails a buyer some
-- days after their order is delivered, on a new channel reviews. Its yes is reviews_ok: on by default, because the
-- email is about the buyer's own order, and turned off by the email's unsubscribe link or the "Review requests" box in
-- Message choices, each kept in commerce.consents like the other choices. Mission Control reads reviews_ok (its
-- default read on commerce) to choose who is due; the send checks it again.
-- Plan: norave-workspace/08-strategy/tech/PHASE-8-REVIEWS-PLAN.md.

-- +goose Up
ALTER TABLE commerce.customers
    ADD COLUMN reviews_ok    boolean NOT NULL DEFAULT true,
    ADD COLUMN reviews_ok_at timestamptz;
GRANT SELECT (reviews_ok, reviews_ok_at) ON commerce.customers TO order_owner;
GRANT UPDATE (reviews_ok, reviews_ok_at) ON commerce.customers TO order_owner;

ALTER TABLE commerce.consents DROP CONSTRAINT consents_channel_check;
ALTER TABLE commerce.consents ADD CONSTRAINT consents_channel_check CHECK (channel IN ('new_batches', 'offers', 'list', 'reviews'));
ALTER TABLE commerce.campaign_emails DROP CONSTRAINT campaign_emails_channel_check;
ALTER TABLE commerce.campaign_emails ADD CONSTRAINT campaign_emails_channel_check CHECK (channel IN ('offers', 'new_batches', 'list', 'reviews'));

-- update_shopper takes the review requests choice as a last, optional argument, so its other callers stay as they
-- are. Its arguments change, so the old one is dropped (CREATE OR REPLACE would add a second function beside it).
DROP FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text);

SET ROLE order_owner;

-- +goose StatementBegin
CREATE FUNCTION commerce.update_shopper(p_token_hash bytea, p_name text, p_contact_ok boolean, p_offers_ok boolean,
                                        p_place text, p_words text, p_reviews_ok boolean DEFAULT NULL)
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
    v_reviews_before boolean;
BEGIN
    SELECT s.customer_id INTO v_customer FROM commerce.session_shopper(p_token_hash) s;
    IF v_customer IS NULL THEN
        RETURN false;
    END IF;
    -- The yes to every new batch as the account page and Mission Control's list read it: a guest kept with
    -- contact_ok only for a list they joined has not said it.
    SELECT (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL))),
           c.offers_ok, c.reviews_ok
    INTO v_batches_before, v_offers_before, v_reviews_before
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
                             THEN now() ELSE c.offers_ok_at END,
        reviews_ok    = coalesce(p_reviews_ok, c.reviews_ok),
        reviews_ok_at = CASE WHEN p_reviews_ok IS NOT NULL AND p_reviews_ok IS DISTINCT FROM c.reviews_ok
                             THEN now() ELSE c.reviews_ok_at END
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
    IF p_reviews_ok IS NOT NULL AND p_reviews_ok IS DISTINCT FROM v_reviews_before THEN
        INSERT INTO commerce.consents (customer_id, channel, yes, place, words)
        VALUES (v_customer, 'reviews', p_reviews_ok, p_place, p_words);
    END IF;
    RETURN true;
END;
$$;
-- +goose StatementEnd

-- As the owner: only the owner can take back the run right every new function gives everyone.
REVOKE ALL ON FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text, boolean) TO store_api;

-- unsubscribe_email as in 00042, and a review request's link turns off the review requests yes.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.unsubscribe_email(p_unsub_hash bytea, p_words text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_send uuid;
    v_customer uuid;
    v_channel text;
    v_kind text;
    v_list uuid;
    v_was boolean := false;
BEGIN
    SELECT s.id, s.customer_id, e.channel, e.list_kind, e.list_id
    INTO v_send, v_customer, v_channel, v_kind, v_list
    FROM commerce.message_sends s
    JOIN commerce.campaign_emails e ON e.id = s.email_id
    WHERE s.unsub_hash = p_unsub_hash
    FOR UPDATE OF s;
    IF v_send IS NULL THEN
        RETURN NULL;
    END IF;
    -- A link used before still turns the choice off when the person said yes again since: it means no now.
    IF v_channel = 'offers' THEN
        SELECT c.offers_ok INTO v_was FROM commerce.customers c WHERE c.id = v_customer FOR UPDATE;
        UPDATE commerce.customers c SET offers_ok = false, offers_ok_at = now() WHERE c.id = v_customer AND c.offers_ok;
    ELSIF v_channel = 'new_batches' THEN
        -- As the account page: the lists the person joined keep their own yes.
        SELECT (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL)))
        INTO v_was FROM commerce.customers c WHERE c.id = v_customer FOR UPDATE;
        UPDATE commerce.list_joins j SET told_ok = true
        FROM commerce.customers c
        WHERE c.id = v_customer AND c.contact_ok AND j.customer_id = v_customer AND NOT j.told_ok;
        UPDATE commerce.customers c SET contact_ok = false, contact_ok_at = now() WHERE c.id = v_customer AND c.contact_ok;
    ELSIF v_channel = 'reviews' THEN
        SELECT c.reviews_ok INTO v_was FROM commerce.customers c WHERE c.id = v_customer FOR UPDATE;
        UPDATE commerce.customers c SET reviews_ok = false, reviews_ok_at = now() WHERE c.id = v_customer AND c.reviews_ok;
    ELSE
        DELETE FROM commerce.list_joins j WHERE j.customer_id = v_customer AND j.list_kind = v_kind AND j.list_id = v_list;
        v_was := FOUND;
    END IF;
    IF coalesce(v_was, false) THEN
        INSERT INTO commerce.consents (customer_id, channel, yes, place, words, list_kind, list_id)
        VALUES (v_customer, v_channel, false, 'email', p_words,
                CASE WHEN v_channel = 'list' THEN v_kind END, CASE WHEN v_channel = 'list' THEN v_list END);
    END IF;
    UPDATE commerce.message_sends s SET unsub_at = coalesce(s.unsub_at, now()) WHERE s.id = v_send;
    RETURN v_channel;
END;
$$;
-- +goose StatementEnd

RESET ROLE;

-- +goose Down
DROP FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text, boolean);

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

REVOKE ALL ON FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.update_shopper(bytea, text, boolean, boolean, text, text) TO store_api;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.unsubscribe_email(p_unsub_hash bytea, p_words text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_send uuid;
    v_customer uuid;
    v_channel text;
    v_kind text;
    v_list uuid;
    v_was boolean := false;
BEGIN
    SELECT s.id, s.customer_id, e.channel, e.list_kind, e.list_id
    INTO v_send, v_customer, v_channel, v_kind, v_list
    FROM commerce.message_sends s
    JOIN commerce.campaign_emails e ON e.id = s.email_id
    WHERE s.unsub_hash = p_unsub_hash
    FOR UPDATE OF s;
    IF v_send IS NULL THEN
        RETURN NULL;
    END IF;
    -- A link used before still turns the choice off when the person said yes again since: it means no now.
    IF v_channel = 'offers' THEN
        SELECT c.offers_ok INTO v_was FROM commerce.customers c WHERE c.id = v_customer FOR UPDATE;
        UPDATE commerce.customers c SET offers_ok = false, offers_ok_at = now() WHERE c.id = v_customer AND c.offers_ok;
    ELSIF v_channel = 'new_batches' THEN
        -- As the account page: the lists the person joined keep their own yes.
        SELECT (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL)))
        INTO v_was FROM commerce.customers c WHERE c.id = v_customer FOR UPDATE;
        UPDATE commerce.list_joins j SET told_ok = true
        FROM commerce.customers c
        WHERE c.id = v_customer AND c.contact_ok AND j.customer_id = v_customer AND NOT j.told_ok;
        UPDATE commerce.customers c SET contact_ok = false, contact_ok_at = now() WHERE c.id = v_customer AND c.contact_ok;
    ELSE
        DELETE FROM commerce.list_joins j WHERE j.customer_id = v_customer AND j.list_kind = v_kind AND j.list_id = v_list;
        v_was := FOUND;
    END IF;
    IF coalesce(v_was, false) THEN
        INSERT INTO commerce.consents (customer_id, channel, yes, place, words, list_kind, list_id)
        VALUES (v_customer, v_channel, false, 'email', p_words,
                CASE WHEN v_channel = 'list' THEN v_kind END, CASE WHEN v_channel = 'list' THEN v_list END);
    END IF;
    UPDATE commerce.message_sends s SET unsub_at = coalesce(s.unsub_at, now()) WHERE s.id = v_send;
    RETURN v_channel;
END;
$$;
-- +goose StatementEnd

RESET ROLE;

REVOKE UPDATE (reviews_ok, reviews_ok_at) ON commerce.customers FROM order_owner;
REVOKE SELECT (reviews_ok, reviews_ok_at) ON commerce.customers FROM order_owner;
ALTER TABLE commerce.customers
    DROP COLUMN reviews_ok_at,
    DROP COLUMN reviews_ok;
-- The checks keep 'reviews': a record of what a shopper agreed to is never removed.
