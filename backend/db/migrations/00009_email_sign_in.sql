-- S8b-6 More ways in: an email and a 6 digit code (which is also the sign up), an optional password set only after a
-- code or Google has just proved the inbox, and the Google profile photo. Plan: S8B-SHOPPER-ACCOUNTS-PLAN.md,
-- "Revision 1".
--
-- As in 00008, the store's login (store_api) never reads codes, passwords or attempts: it reaches them only through
-- the functions below, owned by order_owner. A password lives in its own table, so Mission Control, which reads the
-- people table, never sees one either. Nothing here tells anyone whether an email has an account: a code is sent
-- (or quietly not, past the hourly limit) the same way for every email, and a password check answers the same for a
-- wrong password and for an email with no password.
--
-- The functions are made as order_owner (the migrator may switch to it, as in 00003), so they can replace and sit
-- beside the ones from 00008, and their grants are given by their owner.

-- +goose Up
-- A sign in code sent by email. Keyed by the hash of a random secret kept in the asking browser's HttpOnly cookie, so
-- a code works only in the browser that asked for it. The code itself is kept as SHA-256(secret || code), so the table
-- alone cannot be searched for codes. Lasts 10 minutes, works once, and is gone after 5 wrong tries.
CREATE TABLE commerce.email_codes (
    secret_hash bytea PRIMARY KEY CHECK (length(secret_hash) = 32),
    email       public.citext NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
    code_hash   bytea NOT NULL CHECK (length(code_hash) = 32),
    tries       smallint NOT NULL DEFAULT 0,
    next_path   text NOT NULL CHECK (length(next_path) BETWEEN 1 AND 300 AND left(next_path, 1) = '/'),
    expires_at  timestamptz NOT NULL
);
CREATE INDEX email_codes_expires_idx ON commerce.email_codes (expires_at);

-- Codes sent and password tries, per email, for the limits. network is a one way hash of the shopper's network made
-- by the store with a key it never keeps, so no address is stored. Kept for a day.
CREATE TABLE commerce.auth_attempts (
    id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind    text NOT NULL CHECK (kind IN ('code_sent', 'password_try')),
    email   public.citext NOT NULL,
    network text NOT NULL DEFAULT '' CHECK (length(network) <= 64),
    at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_attempts_email_idx ON commerce.auth_attempts (kind, email, at DESC);
CREATE INDEX auth_attempts_at_idx ON commerce.auth_attempts (at);

-- A person's optional password, as an argon2id hash (the encoded form, with its own salt and settings).
CREATE TABLE commerce.customer_passwords (
    customer_id uuid PRIMARY KEY REFERENCES commerce.customers (id) ON DELETE CASCADE,
    hash        text NOT NULL CHECK (length(hash) BETWEEN 20 AND 300),
    set_at      timestamptz NOT NULL DEFAULT now()
);

-- The Google profile photo's address, refreshed at every Google sign in.
ALTER TABLE commerce.customers
    ADD COLUMN photo_url text CHECK (photo_url IS NULL OR (length(photo_url) <= 500 AND left(photo_url, 8) = 'https://'));

-- When this browser last proved the inbox (a code, or Google). Setting a password needs a proof within 15 minutes.
-- A password sign in is not a proof.
ALTER TABLE commerce.shopper_sessions ADD COLUMN proved_at timestamptz;

ALTER TABLE commerce.sign_ins DROP CONSTRAINT sign_ins_method_check;
ALTER TABLE commerce.sign_ins ADD CONSTRAINT sign_ins_method_check CHECK (method IN ('google', 'email_code', 'password'));

-- Inserting into an identity column needs no sequence privilege (as in 00002).
GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.email_codes TO order_owner;
GRANT SELECT, INSERT, DELETE ON commerce.auth_attempts TO order_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.customer_passwords TO order_owner;

-- The store's login reaches codes, attempts and passwords only through the functions below.
REVOKE ALL ON commerce.email_codes, commerce.auth_attempts, commerce.customer_passwords FROM store_api;
-- Mission Control sees whether a person has a password and since when, never the hash, a code or an attempt.
REVOKE ALL ON commerce.email_codes, commerce.auth_attempts, commerce.customer_passwords FROM mc_api;
GRANT SELECT (customer_id, set_at) ON commerce.customer_passwords TO mc_api;

SET ROLE order_owner;

-- +goose StatementBegin
-- The account for a proved email (a code, or Google's verified email): the person with that email, or a new one. A
-- person who was only on a Notify me list becomes an account here, and what anyone could have made by typing that
-- email (their one tap tokens, their device links, their first visit) is ended. A person erased on request is never
-- brought back. Two at once for the same email wait for each other. is_new: the account did not exist before.
-- Internal: called only by the sign in functions below.
CREATE FUNCTION commerce.account_for_email(p_email text, p_name text, p_visit uuid)
RETURNS TABLE (customer_id uuid, is_new boolean, linked boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
    v_signed   timestamptz;
    v_new      boolean := false;
    v_linked   boolean := false;
    v_name     text := left(nullif(btrim(p_name), ''), 80);
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.sign_in.email:' || lower(p_email), 0));
    SELECT c.id, c.signed_up_at INTO v_customer, v_signed
    FROM commerce.customers c
    WHERE c.email OPERATOR(public.=) p_email::public.citext AND c.anonymised_at IS NULL
    FOR UPDATE;
    IF v_customer IS NULL THEN
        INSERT INTO commerce.customers (email, full_name, first_visit_id)
        VALUES (p_email::public.citext, v_name, p_visit)
        RETURNING id INTO v_customer;
        v_new := true;
    ELSIF v_signed IS NULL THEN
        v_new := true;
        v_linked := true;
        DELETE FROM commerce.customer_tokens t WHERE t.customer_id = v_customer;
        DELETE FROM commerce.customer_visitors cv WHERE cv.customer_id = v_customer;
        UPDATE commerce.customers c SET first_visit_id = p_visit WHERE c.id = v_customer;
    END IF;
    UPDATE commerce.customers c
    SET signed_up_at = coalesce(c.signed_up_at, now()),
        terms_accepted_at = coalesce(c.terms_accepted_at, now()),
        full_name = coalesce(c.full_name, v_name)
    WHERE c.id = v_customer;
    RETURN QUERY SELECT v_customer, v_new, v_linked;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Opens a session for a person after a sign in: refuses a blocked person (false), ends the browser's earlier session,
-- keeps the newest 10, marks when the inbox was proved (Google and codes; not a password), and records the sign in.
-- Internal: called only by the sign in functions.
CREATE FUNCTION commerce.open_session(
    p_customer uuid, p_token_hash bytea, p_old_hash bytea, p_device text, p_visit uuid, p_method text, p_is_new boolean
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_visit uuid;
BEGIN
    IF EXISTS (SELECT 1 FROM commerce.customers c WHERE c.id = p_customer AND c.sign_in_blocked_at IS NOT NULL) THEN
        RETURN false;
    END IF;
    SELECT v.id INTO v_visit FROM analytics.visits v WHERE v.id = p_visit;
    IF p_old_hash IS NOT NULL THEN
        DELETE FROM commerce.shopper_sessions s WHERE s.token_hash = p_old_hash;
    END IF;
    INSERT INTO commerce.shopper_sessions (token_hash, customer_id, device, idle_expires_at, absolute_expires_at, proved_at)
    VALUES (p_token_hash, p_customer, left(p_device, 60), now() + interval '30 days', now() + interval '90 days',
            CASE WHEN p_method = 'password' THEN NULL ELSE now() END);
    DELETE FROM commerce.shopper_sessions s
    WHERE s.customer_id = p_customer
      AND (s.idle_expires_at <= now() OR s.absolute_expires_at <= now()
           OR s.id NOT IN (SELECT k.id FROM commerce.shopper_sessions k WHERE k.customer_id = p_customer
                           ORDER BY k.created_at DESC, k.id DESC LIMIT 10));
    UPDATE commerce.customers c SET last_sign_in_at = now() WHERE c.id = p_customer;
    INSERT INTO commerce.sign_ins (customer_id, visit_id, method, is_new) VALUES (p_customer, v_visit, p_method, p_is_new);
    RETURN true;
END;
$$;
-- +goose StatementEnd

DROP FUNCTION commerce.sign_in_google(text, text, text, bytea, bytea, text, uuid);

-- +goose StatementBegin
-- Signs a shopper in after the store has checked Google's signed answer (signature, issuer, audience, expiry, nonce
-- and a verified email). Finds the person by Google's account number, or takes the account for that email (which may
-- have been made by a code), or makes one. The photo address is kept and refreshed. A person erased on request is
-- never brought back. Refusals: SIGN_IN_BLOCKED (42501); EMAIL_TAKEN (23505), the email's person already has another
-- Google sign in.
CREATE FUNCTION commerce.sign_in_google(
    p_subject    text,
    p_email      text,
    p_name       text,
    p_photo      text,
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
    v_new      boolean := false;
    v_linked   boolean := false;
    v_visit    uuid;
    v_photo    text := CASE WHEN length(p_photo) <= 500 AND left(p_photo, 8) = 'https://' THEN p_photo END;
BEGIN
    IF p_subject IS NULL OR p_email IS NULL OR p_token_hash IS NULL OR p_device IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT',
            DETAIL = 'Subject, email, token and device are all required.';
    END IF;
    -- One at a time per Google account, then per email (inside account_for_email), always in this order.
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.sign_in.google:' || p_subject, 0));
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
        UPDATE commerce.customers c SET email = p_email::public.citext
        WHERE c.id = v_customer
          AND (c.email IS NULL OR NOT (c.email OPERATOR(public.=) p_email::public.citext))
          AND NOT EXISTS (SELECT 1 FROM commerce.customers o
                          WHERE o.email OPERATOR(public.=) p_email::public.citext AND o.id <> v_customer);
    ELSE
        SELECT a.customer_id, a.is_new, a.linked INTO v_customer, v_new, v_linked
        FROM commerce.account_for_email(p_email, p_name, v_visit) a;
        IF EXISTS (SELECT 1 FROM commerce.customer_identities i
                   WHERE i.customer_id = v_customer AND i.provider = 'google') THEN
            RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'EMAIL_TAKEN',
                DETAIL = 'That email belongs to a person with another Google sign in.';
        END IF;
        INSERT INTO commerce.customer_identities (customer_id, provider, subject)
        VALUES (v_customer, 'google', p_subject);
    END IF;

    UPDATE commerce.customers c SET photo_url = v_photo WHERE c.id = v_customer;

    IF NOT commerce.open_session(v_customer, p_token_hash, p_old_hash, p_device, v_visit, 'google', v_new) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'SIGN_IN_BLOCKED',
            DETAIL = 'This person may not sign in.';
    END IF;
    RETURN QUERY SELECT v_customer, v_new, v_linked;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Keeps a sign in code for 10 minutes, unless this email already had 3 codes from this network in the last hour, or
-- 10 from anywhere: then false, and the store quietly sends nothing (the page reads the same either way). Keyed on the
-- network too, so someone who knows an email cannot use up its owner's codes from elsewhere. Every email is treated
-- alike, account or not.
CREATE FUNCTION commerce.email_code_put(p_secret_hash bytea, p_email text, p_code_hash bytea, p_next text, p_network text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_here integer;
    v_all  integer;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.email_code:' || lower(p_email), 0));
    DELETE FROM commerce.email_codes e WHERE e.expires_at <= now();
    SELECT count(*) FILTER (WHERE a.network = coalesce(p_network, '')), count(*) INTO v_here, v_all
    FROM commerce.auth_attempts a
    WHERE a.kind = 'code_sent' AND a.email OPERATOR(public.=) p_email::public.citext AND a.at > now() - interval '1 hour';
    IF v_here >= 3 OR v_all >= 10 THEN
        RETURN false;
    END IF;
    INSERT INTO commerce.auth_attempts (kind, email, network) VALUES ('code_sent', p_email::public.citext, coalesce(p_network, ''));
    INSERT INTO commerce.email_codes (secret_hash, email, code_hash, next_path, expires_at)
    VALUES (p_secret_hash, p_email::public.citext, p_code_hash, p_next, now() + interval '10 minutes');
    RETURN true;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Takes back a code whose email could not be sent: the code goes, and it no longer counts towards the limits.
CREATE FUNCTION commerce.email_code_drop(p_secret_hash bytea)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_email public.citext;
BEGIN
    DELETE FROM commerce.email_codes e WHERE e.secret_hash = p_secret_hash RETURNING e.email INTO v_email;
    IF v_email IS NOT NULL THEN
        DELETE FROM commerce.auth_attempts a
        WHERE a.id = (SELECT max(b.id) FROM commerce.auth_attempts b WHERE b.kind = 'code_sent' AND b.email OPERATOR(public.=) v_email);
    END IF;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Signs in with a code from this browser's code flow. result: ok; wrong (one try used); expired (no such code, run
-- out, or 5 wrong tries); blocked. On ok the code is gone, the account is found or made (account_for_email) and a
-- session opened. has_password says whether to offer "Set a password for next time".
CREATE FUNCTION commerce.sign_in_email_code(
    p_secret_hash bytea, p_code_hash bytea, p_token_hash bytea, p_old_hash bytea, p_device text, p_visit uuid
) RETURNS TABLE (result text, customer_id uuid, is_new boolean, next_path text, has_password boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_code     commerce.email_codes%ROWTYPE;
    v_customer uuid;
    v_new      boolean;
    v_linked   boolean;
    v_visit    uuid;
BEGIN
    SELECT e.* INTO v_code FROM commerce.email_codes e WHERE e.secret_hash = p_secret_hash FOR UPDATE;
    IF NOT FOUND OR v_code.expires_at <= now() THEN
        DELETE FROM commerce.email_codes e WHERE e.secret_hash = p_secret_hash;
        RETURN QUERY SELECT 'expired'::text, NULL::uuid, false, NULL::text, false;
        RETURN;
    END IF;
    IF v_code.code_hash <> p_code_hash THEN
        IF v_code.tries + 1 >= 5 THEN
            DELETE FROM commerce.email_codes e WHERE e.secret_hash = p_secret_hash;
            RETURN QUERY SELECT 'expired'::text, NULL::uuid, false, NULL::text, false;
        ELSE
            UPDATE commerce.email_codes e SET tries = e.tries + 1 WHERE e.secret_hash = p_secret_hash;
            RETURN QUERY SELECT 'wrong'::text, NULL::uuid, false, NULL::text, false;
        END IF;
        RETURN;
    END IF;
    DELETE FROM commerce.email_codes e WHERE e.secret_hash = p_secret_hash;
    SELECT v.id INTO v_visit FROM analytics.visits v WHERE v.id = p_visit;
    SELECT a.customer_id, a.is_new, a.linked INTO v_customer, v_new, v_linked
    FROM commerce.account_for_email(v_code.email::text, NULL, v_visit) a;
    IF NOT commerce.open_session(v_customer, p_token_hash, p_old_hash, p_device, v_visit, 'email_code', v_new) THEN
        RETURN QUERY SELECT 'blocked'::text, NULL::uuid, false, NULL::text, false;
        RETURN;
    END IF;
    RETURN QUERY SELECT 'ok'::text, v_customer, v_new, v_code.next_path,
        EXISTS (SELECT 1 FROM commerce.customer_passwords p WHERE p.customer_id = v_customer);
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Counts one password try for an email (account or not) and answers with the stored hash (NULL when the email has no
-- account or no password) and how many tries came before this one in the last 15 minutes. Counting before the check,
-- one email at a time, means many guesses sent at once cannot slip past the limit. The store checks the hash itself
-- and answers alike either way.
CREATE FUNCTION commerce.password_try(p_email text, p_network text)
RETURNS TABLE (hash text, recent_tries integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_tries integer;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.password:' || lower(p_email), 0));
    SELECT count(*) INTO v_tries FROM commerce.auth_attempts a
    WHERE a.kind = 'password_try' AND a.email OPERATOR(public.=) p_email::public.citext AND a.at > now() - interval '15 minutes';
    INSERT INTO commerce.auth_attempts (kind, email, network) VALUES ('password_try', p_email::public.citext, coalesce(p_network, ''));
    RETURN QUERY SELECT (SELECT p.hash FROM commerce.customer_passwords p
                         JOIN commerce.customers c ON c.id = p.customer_id
                         WHERE c.email OPERATOR(public.=) p_email::public.citext AND c.anonymised_at IS NULL),
                        v_tries;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Signs in with a password the store has just checked against p_hash. The hash must still be the person's current
-- one (a password changed in between refuses). result: ok, changed, blocked.
CREATE FUNCTION commerce.sign_in_password(
    p_email text, p_hash text, p_token_hash bytea, p_old_hash bytea, p_device text, p_visit uuid
) RETURNS TABLE (result text, customer_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
BEGIN
    SELECT c.id INTO v_customer
    FROM commerce.customers c
    JOIN commerce.customer_passwords p ON p.customer_id = c.id
    WHERE c.email OPERATOR(public.=) p_email::public.citext AND c.anonymised_at IS NULL AND p.hash = p_hash;
    IF v_customer IS NULL THEN
        RETURN QUERY SELECT 'changed'::text, NULL::uuid;
        RETURN;
    END IF;
    IF NOT commerce.open_session(v_customer, p_token_hash, p_old_hash, p_device, p_visit, 'password', false) THEN
        RETURN QUERY SELECT 'blocked'::text, NULL::uuid;
        RETURN;
    END IF;
    RETURN QUERY SELECT 'ok'::text, v_customer;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Sets or changes the password of the shopper holding this token. Needs the inbox proved on this browser within 15
-- minutes (a code or Google). Every other device is signed out. Answers: set, not_signed_in, not_fresh.
CREATE FUNCTION commerce.set_password(p_token_hash bytea, p_hash text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
    v_session  uuid;
    v_proved   timestamptz;
BEGIN
    SELECT s.customer_id, s.session_id INTO v_customer, v_session FROM commerce.session_shopper(p_token_hash) s;
    IF v_customer IS NULL THEN
        RETURN 'not_signed_in';
    END IF;
    SELECT s.proved_at INTO v_proved FROM commerce.shopper_sessions s WHERE s.id = v_session;
    IF v_proved IS NULL OR v_proved <= now() - interval '15 minutes' THEN
        RETURN 'not_fresh';
    END IF;
    INSERT INTO commerce.customer_passwords (customer_id, hash, set_at) VALUES (v_customer, p_hash, now())
    ON CONFLICT (customer_id) DO UPDATE SET hash = excluded.hash, set_at = excluded.set_at;
    DELETE FROM commerce.shopper_sessions s WHERE s.customer_id = v_customer AND s.id <> v_session;
    RETURN 'set';
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- What the account page needs beyond the person: whether a password is set, and whether this browser may set one now.
CREATE FUNCTION commerce.shopper_sign_in_state(p_token_hash bytea)
RETURNS TABLE (has_password boolean, can_set_password boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT EXISTS (SELECT 1 FROM commerce.customer_passwords p WHERE p.customer_id = m.customer_id),
           coalesce(s.proved_at > now() - interval '15 minutes', false)
    FROM commerce.session_shopper(p_token_hash) m
    JOIN commerce.shopper_sessions s ON s.id = m.session_id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- The hourly job: clears ended sessions, flows and codes that never came back, and attempts older than a day.
CREATE OR REPLACE FUNCTION commerce.clear_ended_sign_ins()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_total integer := 0;
    v_n     integer;
BEGIN
    DELETE FROM commerce.shopper_sessions s WHERE s.idle_expires_at <= now() OR s.absolute_expires_at <= now();
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total := v_total + v_n;
    DELETE FROM commerce.auth_flows f WHERE f.expires_at <= now();
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total := v_total + v_n;
    DELETE FROM commerce.email_codes e WHERE e.expires_at <= now();
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total := v_total + v_n;
    DELETE FROM commerce.auth_attempts a WHERE a.at <= now() - interval '1 day';
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RETURN v_total + v_n;
END;
$$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION commerce.account_for_email(text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.open_session(uuid, bytea, bytea, text, uuid, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.sign_in_google(text, text, text, text, bytea, bytea, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.email_code_put(bytea, text, bytea, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.email_code_drop(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.sign_in_email_code(bytea, bytea, bytea, bytea, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.password_try(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.sign_in_password(text, text, bytea, bytea, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.set_password(bytea, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.shopper_sign_in_state(bytea) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION commerce.sign_in_google(text, text, text, text, bytea, bytea, text, uuid) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.email_code_put(bytea, text, bytea, text, text) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.email_code_drop(bytea) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.sign_in_email_code(bytea, bytea, bytea, bytea, text, uuid) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.password_try(text, text) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.sign_in_password(text, text, bytea, bytea, text, uuid) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.set_password(bytea, text) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.shopper_sign_in_state(bytea) TO store_api;

RESET ROLE;

-- +goose Down
SET ROLE order_owner;
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.clear_ended_sign_ins()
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
DROP FUNCTION commerce.shopper_sign_in_state(bytea);
DROP FUNCTION commerce.set_password(bytea, text);
DROP FUNCTION commerce.sign_in_password(text, text, bytea, bytea, text, uuid);
DROP FUNCTION commerce.password_try(text, text);
DROP FUNCTION commerce.sign_in_email_code(bytea, bytea, bytea, bytea, text, uuid);
DROP FUNCTION commerce.email_code_drop(bytea);
DROP FUNCTION commerce.email_code_put(bytea, text, bytea, text, text);
DROP FUNCTION commerce.sign_in_google(text, text, text, text, bytea, bytea, text, uuid);
-- +goose StatementBegin
-- The 00008 Google sign in, unchanged.
CREATE FUNCTION commerce.sign_in_google(
    p_subject text, p_email text, p_name text, p_token_hash bytea, p_old_hash bytea, p_device text, p_visit uuid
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
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.sign_in.google:' || p_subject, 0));
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.sign_in.email:' || lower(p_email), 0));
    SELECT v.id INTO v_visit FROM analytics.visits v WHERE v.id = p_visit;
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
REVOKE ALL ON FUNCTION commerce.sign_in_google(text, text, text, bytea, bytea, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.sign_in_google(text, text, text, bytea, bytea, text, uuid) TO store_api;
DROP FUNCTION commerce.open_session(uuid, bytea, bytea, text, uuid, text, boolean);
DROP FUNCTION commerce.account_for_email(text, text, uuid);
RESET ROLE;

REVOKE SELECT (customer_id, set_at) ON commerce.customer_passwords FROM mc_api;
DELETE FROM commerce.sign_ins WHERE method <> 'google';
ALTER TABLE commerce.sign_ins DROP CONSTRAINT sign_ins_method_check;
ALTER TABLE commerce.sign_ins ADD CONSTRAINT sign_ins_method_check CHECK (method IN ('google'));
ALTER TABLE commerce.shopper_sessions DROP COLUMN proved_at;
ALTER TABLE commerce.customers DROP COLUMN photo_url;
DROP TABLE commerce.customer_passwords;
DROP TABLE commerce.auth_attempts;
DROP TABLE commerce.email_codes;
