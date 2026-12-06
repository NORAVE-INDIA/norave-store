-- Share links on the store (Phase 17, step 17b, 7 Dec 2026). Mission Control makes the links (catalog.share_links,
-- read here through catalog_public.share_links_v1, which holds only each key's hash). A link that asks for an email
-- sends a six digit code first, kept hashed for 10 minutes with 5 wrong tries, under the same hourly limits as sign in
-- codes (counted in commerce.auth_attempts). Each opening is one row: a hashed viewer key for the browser's cookie, the
-- checked email (none when the link has no gate), when, for how long and which looks. Openings are kept 12 months
-- (the hourly job); Mission Control reads them (17c). Every write goes through the functions below.
-- Plan: norave-workspace/08-strategy/tech/PHASE-17-SHARE-TOOLS-PLAN.md.

-- +goose Up
CREATE TABLE commerce.share_codes (
    secret_hash bytea PRIMARY KEY CHECK (length(secret_hash) = 32),
    link_id     uuid NOT NULL,
    email       public.citext NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
    code_hash   bytea NOT NULL CHECK (length(code_hash) = 32),
    tries       smallint NOT NULL DEFAULT 0,
    expires_at  timestamptz NOT NULL
);
CREATE INDEX share_codes_expires_idx ON commerce.share_codes (expires_at);

CREATE TABLE commerce.share_views (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    link_id      uuid NOT NULL,
    token_hash   bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
    email        public.citext CHECK (email IS NULL OR length(email) BETWEEN 3 AND 254),
    opened_at    timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    seconds      integer NOT NULL DEFAULT 0 CHECK (seconds BETWEEN 0 AND 86400),
    looks        text[] NOT NULL DEFAULT '{}' CHECK (cardinality(looks) <= 200)
);
CREATE INDEX share_views_link_idx ON commerce.share_views (link_id, opened_at DESC);
CREATE INDEX share_views_opened_idx ON commerce.share_views (opened_at);

ALTER TABLE commerce.auth_attempts DROP CONSTRAINT auth_attempts_kind_check;
ALTER TABLE commerce.auth_attempts ADD CONSTRAINT auth_attempts_kind_check CHECK (kind IN ('code_sent', 'password_try', 'share_code'));

-- +goose StatementBegin
-- Keeps a share code; false when the email's hourly limits are reached (send nothing, answer the same).
CREATE FUNCTION commerce.share_code_put(p_secret_hash bytea, p_link uuid, p_email text, p_code_hash bytea, p_network text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_here integer;
    v_all  integer;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('norave.share_code:' || lower(p_email), 0));
    DELETE FROM commerce.share_codes c WHERE c.expires_at <= now();
    SELECT count(*) FILTER (WHERE a.network = coalesce(p_network, '')), count(*) INTO v_here, v_all
    FROM commerce.auth_attempts a
    WHERE a.kind = 'share_code' AND a.email OPERATOR(public.=) p_email::public.citext AND a.at > now() - interval '1 hour';
    IF v_here >= 3 OR v_all >= 10 THEN
        RETURN false;
    END IF;
    INSERT INTO commerce.auth_attempts (kind, email, network) VALUES ('share_code', p_email::public.citext, coalesce(p_network, ''));
    INSERT INTO commerce.share_codes (secret_hash, link_id, email, code_hash, expires_at)
    VALUES (p_secret_hash, p_link, p_email::public.citext, p_code_hash, now() + interval '10 minutes');
    RETURN true;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Takes back a code whose email could not be sent: it goes, and no longer counts towards the limits.
CREATE FUNCTION commerce.share_code_drop(p_secret_hash bytea)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_email public.citext;
BEGIN
    DELETE FROM commerce.share_codes c WHERE c.secret_hash = p_secret_hash RETURNING c.email INTO v_email;
    IF v_email IS NOT NULL THEN
        DELETE FROM commerce.auth_attempts a
        WHERE a.id = (SELECT max(b.id) FROM commerce.auth_attempts b WHERE b.kind = 'share_code' AND b.email OPERATOR(public.=) v_email);
    END IF;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Opens a link for a viewer: with a gate, the code must match (5 wrong tries end it); without (no secret), the viewer
-- is let in. Answers ok, wrong or gone. The caller has already checked the link is live and whether it has a gate.
CREATE FUNCTION commerce.share_open(p_link uuid, p_secret_hash bytea, p_code_hash bytea, p_token_hash bytea)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_code commerce.share_codes%ROWTYPE;
BEGIN
    IF p_secret_hash IS NULL THEN
        INSERT INTO commerce.share_views (link_id, token_hash) VALUES (p_link, p_token_hash);
        RETURN 'ok';
    END IF;
    SELECT * INTO v_code FROM commerce.share_codes c WHERE c.secret_hash = p_secret_hash AND c.link_id = p_link FOR UPDATE;
    IF NOT FOUND OR v_code.expires_at <= now() OR v_code.tries >= 5 THEN
        DELETE FROM commerce.share_codes c WHERE c.secret_hash = p_secret_hash;
        RETURN 'gone';
    END IF;
    IF v_code.code_hash <> p_code_hash THEN
        UPDATE commerce.share_codes c SET tries = c.tries + 1 WHERE c.secret_hash = p_secret_hash;
        RETURN 'wrong';
    END IF;
    DELETE FROM commerce.share_codes c WHERE c.secret_hash = p_secret_hash;
    INSERT INTO commerce.share_views (link_id, token_hash, email) VALUES (p_link, p_token_hash, v_code.email);
    RETURN 'ok';
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- The viewer's opening of this link from their cookie, seen in the last 12 hours: found, and the checked email.
CREATE FUNCTION commerce.share_viewer(p_link uuid, p_token_hash bytea)
RETURNS TABLE (found boolean, email text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT true, v.email::text FROM commerce.share_views v
    WHERE v.link_id = p_link AND v.token_hash = p_token_hash AND v.last_seen_at > now() - interval '12 hours';
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- Notes time spent (at most a minute a call) and a look seen, for Mission Control (17c).
CREATE FUNCTION commerce.share_seen(p_link uuid, p_token_hash bytea, p_seconds integer, p_look text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    UPDATE commerce.share_views v
    SET last_seen_at = now(),
        seconds = least(v.seconds + least(greatest(coalesce(p_seconds, 0), 0), 60), 86400),
        looks = CASE WHEN coalesce(p_look, '') = '' OR p_look = ANY (v.looks) OR cardinality(v.looks) >= 200 OR length(p_look) > 80
                     THEN v.looks ELSE array_append(v.looks, p_look) END
    WHERE v.link_id = p_link AND v.token_hash = p_token_hash AND v.last_seen_at > now() - interval '12 hours';
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
-- The hourly clean up: codes past their time, openings older than 12 months.
CREATE FUNCTION commerce.share_purge()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    DELETE FROM commerce.share_codes WHERE expires_at <= now();
    DELETE FROM commerce.share_views WHERE opened_at < now() - interval '12 months';
$$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION commerce.share_code_put(bytea, uuid, text, bytea, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.share_code_drop(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.share_open(uuid, bytea, bytea, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.share_viewer(uuid, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.share_seen(uuid, bytea, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.share_purge() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.share_code_put(bytea, uuid, text, bytea, text) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.share_code_drop(bytea) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.share_open(uuid, bytea, bytea, bytea) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.share_viewer(uuid, bytea) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.share_seen(uuid, bytea, integer, text) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.share_purge() TO store_api;

-- +goose Down
DROP FUNCTION commerce.share_purge();
DROP FUNCTION commerce.share_seen(uuid, bytea, integer, text);
DROP FUNCTION commerce.share_viewer(uuid, bytea);
DROP FUNCTION commerce.share_open(uuid, bytea, bytea, bytea);
DROP FUNCTION commerce.share_code_drop(bytea);
DROP FUNCTION commerce.share_code_put(bytea, uuid, text, bytea, text);
DELETE FROM commerce.auth_attempts WHERE kind = 'share_code';
ALTER TABLE commerce.auth_attempts DROP CONSTRAINT auth_attempts_kind_check;
ALTER TABLE commerce.auth_attempts ADD CONSTRAINT auth_attempts_kind_check CHECK (kind IN ('code_sent', 'password_try'));
DROP TABLE commerce.share_views;
DROP TABLE commerce.share_codes;
