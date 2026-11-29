-- A guest who joined a list is kept with contact_ok true, which only means "tell me about that list". When they later
-- tick "Email me when a new batch opens" in their account, the value does not change, so the old function never
-- kept the time they agreed and Mission Control's Every new batch list left them out. Now the first explicit choice
-- always keeps its time. The account page reads the same rule as that list (see GetShopper).

-- +goose Up
SET ROLE order_owner;
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.update_shopper(p_token_hash bytea, p_name text, p_contact_ok boolean)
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
        contact_ok_at = CASE WHEN p_contact_ok IS NOT NULL
                              AND (p_contact_ok IS DISTINCT FROM c.contact_ok OR c.contact_ok_at IS NULL)
                             THEN now() ELSE c.contact_ok_at END
    WHERE c.id = v_customer;
    RETURN true;
END;
$$;
-- +goose StatementEnd
RESET ROLE;

-- +goose Down
SET ROLE order_owner;
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.update_shopper(p_token_hash bytea, p_name text, p_contact_ok boolean)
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
RESET ROLE;
