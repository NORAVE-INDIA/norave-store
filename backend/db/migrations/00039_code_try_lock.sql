-- Guessing redeem codes, made exact (Phase 7, step 7b2 review, 5 Dec 2026). A network's day of 30 wrong tries was
-- read and then written in two statements, so a burst of requests at once could all pass the count. take_code_try
-- takes a lock on the network, counts its last day and keeps a try in one step, answering the try's id (so a code
-- that turns out to exist gives it back) or nothing once the day is used.
-- Plan: norave-workspace/08-strategy/tech/PHASE-7-CODES-PLAN.md.

-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION commerce.take_code_try(p_network text, p_cap int)
RETURNS bigint
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_id bigint;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('code-tries:' || p_network, 0));
    IF (SELECT count(*) FROM commerce.code_tries WHERE network = p_network AND at > now() - interval '1 day') >= p_cap THEN
        RETURN NULL;
    END IF;
    INSERT INTO commerce.code_tries (network) VALUES (p_network) RETURNING id INTO v_id;
    RETURN v_id;
END;
$$;
-- +goose StatementEnd
REVOKE ALL ON FUNCTION commerce.take_code_try(text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.take_code_try(text, int) TO store_api;

-- +goose Down
DROP FUNCTION commerce.take_code_try(text, int);
