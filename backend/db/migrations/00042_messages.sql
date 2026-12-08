-- Campaign emails (Phase 15, step 15a, 8 Dec 2026). Mission Control writes a campaign's email and who should get it
-- and publishes both for the store (step 15d); the store keeps a copy (commerce.campaign_emails, one row per email,
-- several per campaign), queues one row per person (commerce.message_sends) and sends them a few at a time each time
-- Mission Control's worker calls the signed /internal/v1/messages/run, checking the person's choice again at the
-- moment of sending. A row is claimed before its email goes, so nothing is sent twice.
-- Every email carries an unsubscribe link whose token is kept only as its SHA-256; using it turns that one choice
-- off and adds a commerce.consents row with the new place 'email'. Mission Control reads both tables (its default
-- read on commerce), never the token hashes. A person's rows go with them (the foreign keys).
-- Plan: norave-workspace/08-strategy/tech/PHASE-15-CAMPAIGNS-PLAN.md.

-- +goose Up
CREATE TABLE commerce.campaign_emails (
    -- Mission Control's id for the email, so a repeated notice finds the same row.
    id            uuid PRIMARY KEY,
    -- The campaign it belongs to in Mission Control (a campaign holds several emails).
    campaign_id   uuid NOT NULL,
    -- Who may get it: offers (offers_ok), new_batches (the Every new batch yes), list (one Notify me list).
    channel       text NOT NULL CHECK (channel IN ('offers', 'new_batches', 'list')),
    list_kind     text CHECK (list_kind IN ('product', 'collection')),
    list_id       uuid,
    subject       text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 150),
    body          text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
    button_label  text NOT NULL DEFAULT '' CHECK (char_length(button_label) <= 40),
    -- A store path for the one button, like /products/the-ranger; empty means no button.
    -- One leading slash only: //host or /\host would lead to another site.
    button_path   text NOT NULL DEFAULT '' CHECK (button_path = '' OR (button_path ~ '^/([^/\\]|$)' AND char_length(button_path) <= 300)),
    -- The campaign code its links carry (utm_campaign).
    code          text NOT NULL CHECK (code ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
    send_after    timestamptz NOT NULL DEFAULT now(),
    called_off_at timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT campaign_emails_list_ref CHECK ((channel = 'list') = (list_kind IS NOT NULL AND list_id IS NOT NULL)
                                         AND (list_kind IS NULL) = (list_id IS NULL))
);

CREATE TABLE commerce.message_sends (
    id          uuid PRIMARY KEY DEFAULT uuidv7(),
    email_id    uuid NOT NULL REFERENCES commerce.campaign_emails (id) ON DELETE CASCADE,
    customer_id uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    -- When the person said yes to what this email is for: the queue sends the earliest joiners first.
    joined_at   timestamptz NOT NULL,
    -- queued: waiting; sending: claimed, its email going now; sent; failed (refused, the reason says why); skipped
    -- (the person said no, or may not get it, by the time it was due); unknown (stopped mid send, or no clear answer
    -- from the sender: it may have arrived, so it is never sent again, keeps its unsubscribe link and counts as sent).
    status      text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped', 'unknown')),
    reason      text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 40),
    queued_at   timestamptz NOT NULL DEFAULT now(),
    -- Not sent before this time: the campaign's time, the next morning after quiet hours, or tomorrow for the one a
    -- day rule and the daily share.
    not_before  timestamptz NOT NULL DEFAULT now(),
    claimed_at  timestamptz,
    sent_at     timestamptz,
    unsub_hash  bytea UNIQUE CHECK (unsub_hash IS NULL OR length(unsub_hash) = 32),
    unsub_at    timestamptz,
    CONSTRAINT message_sends_once UNIQUE (email_id, customer_id)
);
-- The queue, earliest first.
CREATE INDEX message_sends_queue_idx ON commerce.message_sends (not_before, joined_at) WHERE status = 'queued';
-- One a day per person and the day's count.
CREATE INDEX message_sends_customer_idx ON commerce.message_sends (customer_id, sent_at DESC) WHERE sent_at IS NOT NULL;
CREATE INDEX message_sends_sent_idx ON commerce.message_sends (sent_at) WHERE sent_at IS NOT NULL;
-- Rows stopped mid send, found at the start of every run, and the unclear ones, which count as sent for the day.
CREATE INDEX message_sends_sending_idx ON commerce.message_sends (claimed_at) WHERE status IN ('sending', 'unknown');

-- An unsubscribe link is a new place a choice is made.
ALTER TABLE commerce.consents DROP CONSTRAINT consents_place_check;
ALTER TABLE commerce.consents ADD CONSTRAINT consents_place_check CHECK (place IN ('account', 'welcome', 'notify', 'signup', 'email'));

-- Mission Control reads the send log but never a token hash.
REVOKE SELECT ON commerce.message_sends FROM mc_api;
GRANT SELECT (id, email_id, customer_id, joined_at, status, reason, queued_at, not_before, claimed_at, sent_at, unsub_at)
    ON commerce.message_sends TO mc_api;

-- unsubscribe_email is the unsubscribe link: by the hash of its token it turns off the one choice the email went out
-- on (offers, every new batch as the account page does it, or that one Notify me list), records the no with the
-- words shown, and marks the link used. A choice only ever changes through a function like this, which the store
-- runs as the owner of shoppers' choices (as update_shopper does with a session). The channel, or NULL when no
-- email has that link. Using a link twice changes nothing more, unless the person said yes again in between.
GRANT SELECT (id, email_id, customer_id, unsub_hash, unsub_at), UPDATE (unsub_at) ON commerce.message_sends TO order_owner;
GRANT SELECT (id, channel, list_kind, list_id) ON commerce.campaign_emails TO order_owner;

SET ROLE order_owner;

-- +goose StatementBegin
CREATE FUNCTION commerce.unsubscribe_email(p_unsub_hash bytea, p_words text)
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

-- As the owner: only the owner can take back the run right every new function gives everyone.
REVOKE ALL ON FUNCTION commerce.unsubscribe_email(bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.unsubscribe_email(bytea, text) TO store_api;

RESET ROLE;

-- +goose Down
DROP FUNCTION commerce.unsubscribe_email(bytea, text);
DROP TABLE commerce.message_sends;
DROP TABLE commerce.campaign_emails;
-- consents keeps 'email' in its check: a record of what a shopper agreed to is never removed.
