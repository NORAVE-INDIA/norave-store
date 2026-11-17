-- S8b Shopper accounts with Google sign in. An account is the same commerce.customers row Notify me makes (S7e),
-- with a Google sign in attached. Plan: norave-workspace/08-strategy/tech/S8B-SHOPPER-ACCOUNTS-PLAN.md.
--
-- Sessions, Google sign ins and the one use sign in flows are reached only through the functions below, owned by
-- order_owner (no login), the store's owner of guarded commerce functions. The store's login (store_api) cannot read
-- those tables at all, so a mistake in a query can never list sessions. Every shopper function takes the hash of the
-- shopper's own session token, never a person's id, so the store can only ever act for the person whose browser
-- holds that token. Mission Control (mc_api) reads the account columns it shows, never a token hash or Google's
-- account number, and signs a shopper out or blocks them only through two functions of its own.

-- +goose Up
ALTER TABLE commerce.customers
    ADD COLUMN signed_up_at       timestamptz,
    ADD COLUMN last_sign_in_at    timestamptz,
    ADD COLUMN sign_in_blocked_at timestamptz,
    -- When the Terms and the Privacy notice were accepted. Mission Control keeps every published version, so the
    -- date shows which words were shown.
    ADD COLUMN terms_accepted_at  timestamptz,
    -- When the shopper last turned "Email me when a new batch opens" on or off (contact_ok).
    ADD COLUMN contact_ok_at      timestamptz,
    ADD CONSTRAINT customers_name_length CHECK (full_name IS NULL OR length(full_name) BETWEEN 1 AND 80);

-- One row per way a person signs in. Only Google for now; Google's account number (sub) is the key, never the email.
CREATE TABLE commerce.customer_identities (
    id           uuid PRIMARY KEY DEFAULT uuidv7(),
    customer_id  uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    provider     text NOT NULL CHECK (provider IN ('google')),
    subject      text NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
    linked_at    timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT customer_identities_once UNIQUE (provider, subject)
);
CREATE INDEX customer_identities_customer_idx ON commerce.customer_identities (customer_id);

-- A signed in browser. The token lives only in the shopper's HttpOnly cookie; only its SHA-256 is kept. A session
-- ends 30 days after its last use and never lasts more than 90 days.
CREATE TABLE commerce.shopper_sessions (
    id                  uuid PRIMARY KEY DEFAULT uuidv7(),
    token_hash          bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
    customer_id         uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    -- A short name such as "iPhone, Safari", worked out on the server. Never the full browser string or an address.
    device              text NOT NULL CHECK (length(device) BETWEEN 1 AND 60),
    created_at          timestamptz NOT NULL DEFAULT now(),
    last_seen_at        timestamptz NOT NULL DEFAULT now(),
    idle_expires_at     timestamptz NOT NULL,
    absolute_expires_at timestamptz NOT NULL
);
CREATE INDEX shopper_sessions_customer_idx ON commerce.shopper_sessions (customer_id, created_at DESC);
CREATE INDEX shopper_sessions_idle_idx ON commerce.shopper_sessions (idle_expires_at);

-- A sign in that has gone to Google and not come back yet. Keyed by the hash of a random secret kept in the
-- browser's HttpOnly cookie, so the answer from Google is only taken in the browser that asked. Used once, gone
-- after 10 minutes.
CREATE TABLE commerce.auth_flows (
    secret_hash bytea PRIMARY KEY CHECK (length(secret_hash) = 32),
    state       text NOT NULL CHECK (length(state) BETWEEN 32 AND 128),
    nonce       text NOT NULL CHECK (length(nonce) BETWEEN 32 AND 128),
    verifier    text NOT NULL CHECK (length(verifier) BETWEEN 43 AND 128),
    next_path   text NOT NULL CHECK (length(next_path) BETWEEN 1 AND 300 AND left(next_path, 1) = '/'),
    expires_at  timestamptz NOT NULL
);
CREATE INDEX auth_flows_expires_idx ON commerce.auth_flows (expires_at);

-- Every sign in, for Mission Control: when, on which visit, and whether it made the account. Removed with the person.
CREATE TABLE commerce.sign_ins (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    visit_id    uuid REFERENCES analytics.visits (id) ON DELETE SET NULL,
    method      text NOT NULL CHECK (method IN ('google')),
    is_new      boolean NOT NULL,
    at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sign_ins_customer_idx ON commerce.sign_ins (customer_id, at DESC);
CREATE INDEX sign_ins_visit_idx ON commerce.sign_ins (visit_id) WHERE visit_id IS NOT NULL;

-- A bag can belong to an account: at most one per account. A guest bag has none.
ALTER TABLE commerce.bags ADD COLUMN customer_id uuid REFERENCES commerce.customers (id) ON DELETE CASCADE;
CREATE UNIQUE INDEX bags_customer_key ON commerce.bags (customer_id) WHERE customer_id IS NOT NULL;

-- +goose StatementBegin
-- Keeps a sign in flow for 10 minutes.
CREATE FUNCTION commerce.auth_flow_put(
    p_secret_hash bytea, p_state text, p_nonce text, p_verifier text, p_next text
) RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    DELETE FROM commerce.auth_flows WHERE expires_at <= now();
    INSERT INTO commerce.auth_flows (secret_hash, state, nonce, verifier, next_path, expires_at)
    VALUES (p_secret_hash, p_state, p_nonce, p_verifier, p_next, now() + interval '10 minutes');
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Takes a sign in flow once: it is deleted as it is read, and nothing comes back once it has run out.
CREATE FUNCTION commerce.auth_flow_take(p_secret_hash bytea)
RETURNS TABLE (state text, nonce text, verifier text, next_path text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    WITH taken AS (
        DELETE FROM commerce.auth_flows f
        WHERE f.secret_hash = p_secret_hash
        RETURNING f.state, f.nonce, f.verifier, f.next_path, f.expires_at
    )
    SELECT t.state, t.nonce, t.verifier, t.next_path FROM taken t WHERE t.expires_at > now()
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Signs a shopper in after the store has checked Google's signed answer (signature, issuer, audience, expiry, nonce
-- and a verified email). In one transaction it finds the person by Google's account number; or links a person with
-- the same email who has no sign in yet (a Notify me person); or makes a new person. Linking ends what someone
-- else could have made by typing that email: the person's one tap tokens, their device links and their first visit
-- (their lists stay, shown on the account page with Leave). A person erased on request (anonymised) is never
-- brought back: their old Google sign in is let go and a new person is made. Two sign ins at once for the same Google
-- account or email wait for each other. A blocked person is refused. It then ends the browser's earlier session
-- (p_old_hash), makes the new one, keeps the newest 10, and records the sign in.
-- Refusals: SIGN_IN_BLOCKED (42501), EMAIL_TAKEN (23505, the email belongs to a person with another Google sign in).
CREATE FUNCTION commerce.sign_in_google(
    p_subject    text,
    p_email      text,
    p_name       text,
    p_token_hash bytea,
    p_old_hash   bytea,
    p_device     text,
    p_visit      uuid
) RETURNS TABLE (customer_id uuid, is_new boolean, linked boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
    v_blocked  timestamptz;
    v_new      boolean := false;
    v_linked   boolean := false;
    v_visit    uuid;
    v_name     text := left(nullif(btrim(p_name), ''), 80);
BEGIN
    IF p_subject IS NULL OR p_email IS NULL OR p_token_hash IS NULL OR p_device IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT',
            DETAIL = 'Subject, email, token and device are all required.';
    END IF;
    -- One at a time per Google account and per email, always in this order, so two at once never both make a person.
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.sign_in.google:' || p_subject, 0));
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.sign_in.email:' || lower(p_email), 0));
    SELECT v.id INTO v_visit FROM analytics.visits v WHERE v.id = p_visit;

    -- A Google sign in of a person erased on request is let go: they start again as a new person.
    DELETE FROM commerce.customer_identities i
    USING commerce.customers c
    WHERE i.provider = 'google' AND i.subject = p_subject AND c.id = i.customer_id AND c.anonymised_at IS NOT NULL;

    SELECT i.customer_id INTO v_customer
    FROM commerce.customer_identities i
    WHERE i.provider = 'google' AND i.subject = p_subject
    FOR UPDATE;

    IF v_customer IS NOT NULL THEN
        UPDATE commerce.customer_identities SET last_used_at = now()
        WHERE provider = 'google' AND subject = p_subject;
        -- Google's email changed: follow it, unless another person already has that email.
        -- citext's own equality is named in full: the fixed search path would otherwise compare as plain text.
        UPDATE commerce.customers c SET email = p_email::public.citext
        WHERE c.id = v_customer
          AND (c.email IS NULL OR NOT (c.email OPERATOR(public.=) p_email::public.citext))
          AND NOT EXISTS (SELECT 1 FROM commerce.customers o
                          WHERE o.email OPERATOR(public.=) p_email::public.citext AND o.id <> v_customer);
    ELSE
        SELECT c.id INTO v_customer
        FROM commerce.customers c
        WHERE c.email OPERATOR(public.=) p_email::public.citext AND c.anonymised_at IS NULL
        FOR UPDATE;
        IF v_customer IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM commerce.customer_identities i WHERE i.customer_id = v_customer) THEN
                RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'EMAIL_TAKEN',
                    DETAIL = 'That email belongs to a person with another Google sign in.';
            END IF;
            v_linked := true;
            DELETE FROM commerce.customer_tokens t WHERE t.customer_id = v_customer;
            DELETE FROM commerce.customer_visitors cv WHERE cv.customer_id = v_customer;
            UPDATE commerce.customers c SET first_visit_id = v_visit WHERE c.id = v_customer;
        ELSE
            INSERT INTO commerce.customers (email, full_name, first_visit_id)
            VALUES (p_email::public.citext, v_name, v_visit)
            RETURNING id INTO v_customer;
            v_new := true;
        END IF;
        INSERT INTO commerce.customer_identities (customer_id, provider, subject)
        VALUES (v_customer, 'google', p_subject);
        UPDATE commerce.customers c
        SET signed_up_at = now(), terms_accepted_at = now(), full_name = coalesce(c.full_name, v_name)
        WHERE c.id = v_customer;
    END IF;

    SELECT c.sign_in_blocked_at INTO v_blocked FROM commerce.customers c WHERE c.id = v_customer;
    IF v_blocked IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'SIGN_IN_BLOCKED',
            DETAIL = 'This person may not sign in.';
    END IF;

    IF p_old_hash IS NOT NULL THEN
        DELETE FROM commerce.shopper_sessions s WHERE s.token_hash = p_old_hash;
    END IF;
    INSERT INTO commerce.shopper_sessions (token_hash, customer_id, device, idle_expires_at, absolute_expires_at)
    VALUES (p_token_hash, v_customer, left(p_device, 60), now() + interval '30 days', now() + interval '90 days');
    DELETE FROM commerce.shopper_sessions s
    WHERE s.customer_id = v_customer
      AND (s.idle_expires_at <= now() OR s.absolute_expires_at <= now()
           OR s.id NOT IN (SELECT k.id FROM commerce.shopper_sessions k WHERE k.customer_id = v_customer
                           ORDER BY k.created_at DESC, k.id DESC LIMIT 10));

    UPDATE commerce.customers c SET last_sign_in_at = now() WHERE c.id = v_customer;
    INSERT INTO commerce.sign_ins (customer_id, visit_id, method, is_new) VALUES (v_customer, v_visit, 'google', v_new);

    RETURN QUERY SELECT v_customer, v_new, v_linked;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- The person a session token belongs to, while the session lasts and the person is not blocked. The session is
-- marked used, and its 30 days start again, at most once an hour, so reading pages does not write each time.
CREATE FUNCTION commerce.session_shopper(p_token_hash bytea)
RETURNS TABLE (customer_id uuid, session_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_session commerce.shopper_sessions%ROWTYPE;
BEGIN
    SELECT s.* INTO v_session
    FROM commerce.shopper_sessions s
    JOIN commerce.customers c ON c.id = s.customer_id
    WHERE s.token_hash = p_token_hash
      AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
      AND c.sign_in_blocked_at IS NULL AND c.anonymised_at IS NULL;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    IF v_session.last_seen_at < now() - interval '1 hour' THEN
        UPDATE commerce.shopper_sessions s
        SET last_seen_at = now(), idle_expires_at = least(now() + interval '30 days', s.absolute_expires_at)
        WHERE s.id = v_session.id;
    END IF;
    RETURN QUERY SELECT v_session.customer_id, v_session.id;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- The devices the shopper holding this token is signed in on, newest first, marking the one asking.
CREATE FUNCTION commerce.shopper_devices(p_token_hash bytea)
RETURNS TABLE (id uuid, device text, created_at timestamptz, last_seen_at timestamptz, current boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT s.id, s.device, s.created_at, s.last_seen_at, s.token_hash = p_token_hash
    FROM commerce.shopper_sessions s
    WHERE s.customer_id = (SELECT m.customer_id FROM commerce.shopper_sessions m
                           WHERE m.token_hash = p_token_hash
                             AND m.idle_expires_at > now() AND m.absolute_expires_at > now())
      AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
    ORDER BY s.created_at DESC, s.id DESC
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Ends sessions of the shopper holding this token: this one (the default, even when it has run out), or, only with a
-- live session, one other device (p_session) or all of them (p_all). Returns how many ended.
CREATE FUNCTION commerce.sign_out(p_token_hash bytea, p_session uuid DEFAULT NULL, p_all boolean DEFAULT false)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
    v_ended    integer;
BEGIN
    IF NOT p_all AND p_session IS NULL THEN
        DELETE FROM commerce.shopper_sessions s WHERE s.token_hash = p_token_hash;
        GET DIAGNOSTICS v_ended = ROW_COUNT;
        RETURN v_ended;
    END IF;
    SELECT s.customer_id INTO v_customer FROM commerce.session_shopper(p_token_hash) s;
    IF v_customer IS NULL THEN
        RETURN 0;
    END IF;
    IF p_all THEN
        DELETE FROM commerce.shopper_sessions s WHERE s.customer_id = v_customer;
    ELSE
        DELETE FROM commerce.shopper_sessions s WHERE s.customer_id = v_customer AND s.id = p_session;
    END IF;
    GET DIAGNOSTICS v_ended = ROW_COUNT;
    RETURN v_ended;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Changes the name and the batch emails choice of the shopper holding this token. A NULL leaves that part as it is.
-- False when the token holds no session.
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
    UPDATE commerce.customers c
    SET full_name     = coalesce(left(nullif(btrim(p_name), ''), 80), c.full_name),
        contact_ok    = coalesce(p_contact_ok, c.contact_ok),
        contact_ok_at = CASE WHEN p_contact_ok IS NOT NULL AND p_contact_ok IS DISTINCT FROM c.contact_ok
                             THEN now() ELSE c.contact_ok_at END
    WHERE c.id = v_customer;
    RETURN true;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Deletes the account of the shopper holding this token, with their lists, devices and bag (through the foreign
-- keys). Their visits stay without a name. The shopper confirms by typing the account's email (Google cannot prove
-- a fresh sign in: it sends no time of the last password).
-- Answers: deleted, not_signed_in, wrong_email, has_orders (a person with orders is anonymised instead, from S9a).
CREATE FUNCTION commerce.delete_shopper(p_token_hash bytea, p_email text)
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
        RETURN 'has_orders';
    END IF;
    DELETE FROM commerce.customers c WHERE c.id = v_customer;
    RETURN 'deleted';
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Mission Control: signs a person out on every device. Returns how many sessions ended.
CREATE FUNCTION commerce.mc_end_shopper_sessions(p_customer uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_ended integer;
BEGIN
    DELETE FROM commerce.shopper_sessions s WHERE s.customer_id = p_customer;
    GET DIAGNOSTICS v_ended = ROW_COUNT;
    RETURN v_ended;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Mission Control: blocks or unblocks a person's sign in. Blocking also signs them out everywhere. False when there
-- is no such person or nothing changed.
CREATE FUNCTION commerce.mc_set_sign_in_blocked(p_customer uuid, p_blocked boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_changed integer;
BEGIN
    IF p_customer IS NULL OR p_blocked IS NULL THEN
        RETURN false;
    END IF;
    UPDATE commerce.customers c
    SET sign_in_blocked_at = CASE WHEN p_blocked THEN now() END
    WHERE c.id = p_customer AND (c.sign_in_blocked_at IS NULL) = p_blocked;
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF p_blocked THEN
        DELETE FROM commerce.shopper_sessions s WHERE s.customer_id = p_customer;
    END IF;
    RETURN v_changed > 0;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- The hourly job: clears ended sessions and sign in flows that never came back. Returns how many rows went.
CREATE FUNCTION commerce.clear_ended_sign_ins()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_sessions integer;
    v_flows    integer;
BEGIN
    DELETE FROM commerce.shopper_sessions s WHERE s.idle_expires_at <= now() OR s.absolute_expires_at <= now();
    GET DIAGNOSTICS v_sessions = ROW_COUNT;
    DELETE FROM commerce.auth_flows f WHERE f.expires_at <= now();
    GET DIAGNOSTICS v_flows = ROW_COUNT;
    RETURN v_sessions + v_flows;
END;
$$;
-- +goose StatementEnd

-- What the function owner may touch, and nothing more. order_owner already reads orders (transition_order).
GRANT USAGE ON SCHEMA analytics TO order_owner;
GRANT SELECT (id) ON analytics.visits TO order_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.customers TO order_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.customer_identities TO order_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.shopper_sessions TO order_owner;
GRANT SELECT, INSERT, DELETE ON commerce.auth_flows TO order_owner;
GRANT INSERT ON commerce.sign_ins TO order_owner;
GRANT SELECT, DELETE ON commerce.customer_tokens TO order_owner;
GRANT SELECT, DELETE ON commerce.customer_visitors TO order_owner;

REVOKE ALL ON FUNCTION commerce.auth_flow_put(bytea, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.auth_flow_take(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.sign_in_google(text, text, text, bytea, bytea, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.session_shopper(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.shopper_devices(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.sign_out(bytea, uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.update_shopper(bytea, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.delete_shopper(bytea, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.mc_end_shopper_sessions(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.mc_set_sign_in_blocked(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.clear_ended_sign_ins() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION commerce.auth_flow_put(bytea, text, text, text, text) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.auth_flow_take(bytea) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.sign_in_google(text, text, text, bytea, bytea, text, uuid) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.session_shopper(bytea) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.shopper_devices(bytea) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.sign_out(bytea, uuid, boolean) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.update_shopper(bytea, text, boolean) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.delete_shopper(bytea, text) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.clear_ended_sign_ins() TO store_api;
GRANT EXECUTE ON FUNCTION commerce.mc_end_shopper_sessions(uuid) TO mc_api;
GRANT EXECUTE ON FUNCTION commerce.mc_set_sign_in_blocked(uuid, boolean) TO mc_api;

-- Ownership moves last: after it, the migrator can no longer change who may run them.
ALTER FUNCTION commerce.auth_flow_put(bytea, text, text, text, text) OWNER TO order_owner;
ALTER FUNCTION commerce.auth_flow_take(bytea) OWNER TO order_owner;
ALTER FUNCTION commerce.sign_in_google(text, text, text, bytea, bytea, text, uuid) OWNER TO order_owner;
ALTER FUNCTION commerce.session_shopper(bytea) OWNER TO order_owner;
ALTER FUNCTION commerce.shopper_devices(bytea) OWNER TO order_owner;
ALTER FUNCTION commerce.sign_out(bytea, uuid, boolean) OWNER TO order_owner;
ALTER FUNCTION commerce.update_shopper(bytea, text, boolean) OWNER TO order_owner;
ALTER FUNCTION commerce.delete_shopper(bytea, text) OWNER TO order_owner;
ALTER FUNCTION commerce.mc_end_shopper_sessions(uuid) OWNER TO order_owner;
ALTER FUNCTION commerce.mc_set_sign_in_blocked(uuid, boolean) OWNER TO order_owner;
ALTER FUNCTION commerce.clear_ended_sign_ins() OWNER TO order_owner;

-- The store's login reaches sessions, sign ins and flows only through the functions above. It may still read a
-- person (the account page shows their name and email) and change only the columns Notify me fills in, plus
-- anonymised_at (anonymising a person on request stays the store's job); the account columns, the name and a block
-- move only through the functions.
REVOKE ALL ON commerce.customer_identities, commerce.shopper_sessions, commerce.auth_flows, commerce.sign_ins
    FROM store_api;
REVOKE UPDATE ON commerce.customers FROM store_api;
GRANT UPDATE (phone, email, contact_ok, first_visit_id, anonymised_at) ON commerce.customers TO store_api;

-- Mission Control reads what it shows: never a token hash, a flow, or Google's account number.
REVOKE ALL ON commerce.customer_identities, commerce.shopper_sessions, commerce.auth_flows FROM mc_api;
GRANT SELECT (id, customer_id, provider, linked_at, last_used_at) ON commerce.customer_identities TO mc_api;
GRANT SELECT (id, customer_id, device, created_at, last_seen_at, idle_expires_at, absolute_expires_at)
    ON commerce.shopper_sessions TO mc_api;
GRANT SELECT (customer_id) ON commerce.bags TO mc_api;

-- +goose Down
REVOKE SELECT (customer_id) ON commerce.bags FROM mc_api;
REVOKE UPDATE (phone, email, contact_ok, first_visit_id, anonymised_at) ON commerce.customers FROM store_api;
GRANT UPDATE ON commerce.customers TO store_api;
DROP FUNCTION commerce.clear_ended_sign_ins();
DROP FUNCTION commerce.mc_set_sign_in_blocked(uuid, boolean);
DROP FUNCTION commerce.mc_end_shopper_sessions(uuid);
DROP FUNCTION commerce.delete_shopper(bytea, text);
DROP FUNCTION commerce.update_shopper(bytea, text, boolean);
DROP FUNCTION commerce.sign_out(bytea, uuid, boolean);
DROP FUNCTION commerce.shopper_devices(bytea);
DROP FUNCTION commerce.session_shopper(bytea);
DROP FUNCTION commerce.sign_in_google(text, text, text, bytea, bytea, text, uuid);
DROP FUNCTION commerce.auth_flow_take(bytea);
DROP FUNCTION commerce.auth_flow_put(bytea, text, text, text, text);
REVOKE SELECT, DELETE ON commerce.customer_visitors FROM order_owner;
REVOKE SELECT, DELETE ON commerce.customer_tokens FROM order_owner;
REVOKE SELECT, INSERT, UPDATE, DELETE ON commerce.customers FROM order_owner;
REVOKE SELECT (id) ON analytics.visits FROM order_owner;
REVOKE USAGE ON SCHEMA analytics FROM order_owner;
DROP INDEX commerce.bags_customer_key;
ALTER TABLE commerce.bags DROP COLUMN customer_id;
DROP TABLE commerce.sign_ins;
DROP TABLE commerce.auth_flows;
DROP TABLE commerce.shopper_sessions;
DROP TABLE commerce.customer_identities;
ALTER TABLE commerce.customers
    DROP CONSTRAINT customers_name_length,
    DROP COLUMN contact_ok_at,
    DROP COLUMN terms_accepted_at,
    DROP COLUMN sign_in_blocked_at,
    DROP COLUMN last_sign_in_at,
    DROP COLUMN signed_up_at;
