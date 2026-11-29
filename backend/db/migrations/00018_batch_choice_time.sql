-- A guest who joined a list is kept with contact_ok true, which only means "tell me about that list". Two fixes:
-- 1. Ticking "Email me when a new batch opens" in the account did not change the value, so the time of the yes was
--    never kept and Mission Control's Every new batch list left them out. A yes now always keeps its time (a no only
--    when it changes the value, so a time always means a real choice).
-- 2. Unticking set contact_ok false, which also took away the yes of the lists they had joined as a guest (lists read
--    contact_ok OR told_ok). Those joins now keep their own yes (told_ok) first, so only the batch emails stop.
-- The account page reads the same rule as that list (see GetShopper).

-- +goose Up
GRANT SELECT (told_ok), UPDATE (told_ok) ON commerce.list_joins TO order_owner;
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
REVOKE SELECT (told_ok), UPDATE (told_ok) ON commerce.list_joins FROM order_owner;
