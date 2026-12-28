-- Size waits and the birthday note (G3, 27 Dec 2026). A sold out size is a Notify me list of its own: list_kind
-- 'variant', its list_id the size's variant id, told once when that size can be bought again. The birthday note is an
-- email channel of its own: its yes is the birthday the shopper gave for exactly this, so stopping it takes the
-- birthday off the account and records the no. Plan: norave-workspace/08-strategy/tech/SHOPPER-GAPS-PLAN.md.

-- +goose Up
ALTER TABLE commerce.list_joins DROP CONSTRAINT list_joins_list_kind_check;
ALTER TABLE commerce.list_joins ADD CONSTRAINT list_joins_list_kind_check CHECK (list_kind IN ('product', 'collection', 'variant'));
ALTER TABLE commerce.consents DROP CONSTRAINT consents_list_kind_check;
ALTER TABLE commerce.consents ADD CONSTRAINT consents_list_kind_check CHECK (list_kind IN ('product', 'collection', 'variant'));
ALTER TABLE commerce.campaign_emails DROP CONSTRAINT campaign_emails_list_kind_check;
ALTER TABLE commerce.campaign_emails ADD CONSTRAINT campaign_emails_list_kind_check CHECK (list_kind IN ('product', 'collection', 'variant'));

ALTER TABLE commerce.consents DROP CONSTRAINT consents_channel_check;
ALTER TABLE commerce.consents ADD CONSTRAINT consents_channel_check CHECK (channel IN ('new_batches', 'offers', 'list', 'reviews', 'birthday'));
ALTER TABLE commerce.campaign_emails DROP CONSTRAINT campaign_emails_channel_check;
ALTER TABLE commerce.campaign_emails ADD CONSTRAINT campaign_emails_channel_check CHECK (channel IN ('offers', 'new_batches', 'list', 'reviews', 'birthday'));

GRANT SELECT (birth_day), UPDATE (birth_day, birth_month) ON commerce.customer_profiles TO order_owner;

SET ROLE order_owner;

-- unsubscribe_email as in 00049, and a birthday note's link takes the birthday off the account.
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
    ELSIF v_channel = 'birthday' THEN
        -- The birthday was given for this note alone, so a no takes it off the account.
        UPDATE commerce.customer_profiles p SET birth_day = NULL, birth_month = NULL
        WHERE p.customer_id = v_customer AND p.birth_day IS NOT NULL;
        v_was := FOUND;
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
SET ROLE order_owner;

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

REVOKE SELECT (birth_day), UPDATE (birth_day, birth_month) ON commerce.customer_profiles FROM order_owner;
-- The checks keep the new words: a record of what a shopper agreed to is never removed.
