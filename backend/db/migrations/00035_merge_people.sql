-- Merge two records of one person (Phase 6, step 6b, 4 Dec 2026). Someone leaves a number on Notify me, then makes an
-- account with Google: two records. Mission Control (owners and admins, with a fresh code) merges the record without
-- an account into the account. Moved: lists (a list on both is kept once, with the earlier join, a told mark and the
-- list yes), visitor links and choice records; the number when the account has none; the earliest first visit; a
-- signup's yes to every new batch unless the account chose later. The account keeps its own email and number. Then
-- the record without an account is removed (its one tap links end with it). Refused: the same record twice, a
-- record that has an account or orders on the side being removed, an account that is not one, a forgotten person.
-- Plan: norave-workspace/08-strategy/tech/PHASE-6-PEOPLE-PLAN.md.

-- +goose Up
-- What the merge touches, as the function owner, beyond what it may already (00008, 00009, 00011, 00018, 00034).
GRANT SELECT (list_kind, list_id, joined_at, told_at), UPDATE (customer_id, joined_at, told_at) ON commerce.list_joins TO order_owner;
GRANT UPDATE (customer_id) ON commerce.customer_visitors TO order_owner;
GRANT SELECT (customer_id), UPDATE (customer_id) ON commerce.consents TO order_owner;

SET ROLE order_owner;

-- +goose StatementBegin
CREATE FUNCTION commerce.mc_merge_people(p_from uuid, p_into uuid)
RETURNS TABLE (result text, lists_moved integer, lists_joined integer, visitors integer, choices integer, phone_moved boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    f commerce.customers%ROWTYPE;
    t commerce.customers%ROWTYPE;
    v_moved integer := 0;
    v_joined integer := 0;
    v_visitors integer := 0;
    v_choices integer := 0;
    v_phone boolean := false;
    v_yes boolean;
BEGIN
    IF p_from IS NULL OR p_into IS NULL THEN
        RETURN QUERY SELECT 'not_found'::text, 0, 0, 0, 0, false;
        RETURN;
    END IF;
    IF p_from = p_into THEN
        RETURN QUERY SELECT 'same'::text, 0, 0, 0, 0, false;
        RETURN;
    END IF;
    -- Both rows locked in one order, so two merges (or a merge and a sign in) never wait on each other in a circle.
    PERFORM 1 FROM commerce.customers c WHERE c.id IN (p_from, p_into) ORDER BY c.id FOR UPDATE;
    SELECT * INTO f FROM commerce.customers c WHERE c.id = p_from;
    SELECT * INTO t FROM commerce.customers c WHERE c.id = p_into;
    IF f.id IS NULL OR t.id IS NULL THEN
        RETURN QUERY SELECT 'not_found'::text, 0, 0, 0, 0, false;
        RETURN;
    END IF;
    IF f.anonymised_at IS NOT NULL OR t.anonymised_at IS NOT NULL THEN
        RETURN QUERY SELECT 'forgotten'::text, 0, 0, 0, 0, false;
        RETURN;
    END IF;
    IF t.signed_up_at IS NULL THEN
        RETURN QUERY SELECT 'into_no_account'::text, 0, 0, 0, 0, false;
        RETURN;
    END IF;
    IF f.signed_up_at IS NOT NULL
       OR EXISTS (SELECT 1 FROM commerce.customer_identities i WHERE i.customer_id = p_from)
       OR EXISTS (SELECT 1 FROM commerce.customer_passwords pw WHERE pw.customer_id = p_from) THEN
        RETURN QUERY SELECT 'from_has_account'::text, 0, 0, 0, 0, false;
        RETURN;
    END IF;
    -- An order is the record's by its person, or (placed without one) by its email, which the merge would not keep.
    IF EXISTS (SELECT 1 FROM commerce.orders o WHERE o.customer_id = p_from)
       OR (f.email IS NOT NULL AND EXISTS (SELECT 1 FROM commerce.orders o
                                          WHERE o.customer_id IS NULL AND o.email OPERATOR(public.=) f.email)) THEN
        RETURN QUERY SELECT 'from_has_orders'::text, 0, 0, 0, 0, false;
        RETURN;
    END IF;

    -- A guest's contact_ok is their yes to the lists they joined; it travels on each join (told_ok), so the lists keep
    -- it whatever the account chose for every new batch.
    UPDATE commerce.list_joins j
    SET joined_at = LEAST(j.joined_at, o.joined_at),
        told_at   = LEAST(j.told_at, o.told_at),
        told_ok   = j.told_ok OR o.told_ok OR f.contact_ok
    FROM commerce.list_joins o
    WHERE o.customer_id = p_from AND j.customer_id = p_into
      AND j.list_kind = o.list_kind AND j.list_id = o.list_id;
    GET DIAGNOSTICS v_joined = ROW_COUNT;
    UPDATE commerce.list_joins o
    SET customer_id = p_into, told_ok = o.told_ok OR f.contact_ok
    WHERE o.customer_id = p_from
      AND NOT EXISTS (SELECT 1 FROM commerce.list_joins j
                      WHERE j.customer_id = p_into AND j.list_kind = o.list_kind AND j.list_id = o.list_id);
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    UPDATE commerce.customer_visitors v SET customer_id = p_into WHERE v.customer_id = p_from;
    GET DIAGNOSTICS v_visitors = ROW_COUNT;
    UPDATE commerce.consents k SET customer_id = p_into WHERE k.customer_id = p_from;
    GET DIAGNOSTICS v_choices = ROW_COUNT;

    -- The record goes first, so its number is free for the account (numbers are unique). Its own joins left are the
    -- ones the account already had, kept above; its one tap links go with it.
    DELETE FROM commerce.customers c WHERE c.id = p_from;

    -- A signup on the merged record said yes to every new batch; it stands unless the account chose after it.
    v_yes := f.contact_ok AND f.signup_page IS NOT NULL
             AND (t.contact_ok_at IS NULL OR t.contact_ok_at < COALESCE(f.signup_at, f.created_at));
    v_phone := t.phone IS NULL AND f.phone IS NOT NULL;
    UPDATE commerce.customers c
    SET phone          = CASE WHEN v_phone THEN f.phone ELSE c.phone END,
        first_visit_id = CASE WHEN f.first_visit_id IS NOT NULL AND (c.first_visit_id IS NULL OR f.created_at < c.created_at)
                              THEN f.first_visit_id ELSE c.first_visit_id END,
        contact_ok     = c.contact_ok OR v_yes,
        signup_page    = CASE WHEN v_yes THEN COALESCE(c.signup_page, f.signup_page) ELSE c.signup_page END,
        signup_at      = CASE WHEN v_yes THEN COALESCE(c.signup_at, f.signup_at) ELSE c.signup_at END
    WHERE c.id = p_into;

    RETURN QUERY SELECT 'merged'::text, v_moved, v_joined, v_visitors, v_choices, v_phone;
END;
$$;
-- +goose StatementEnd

-- As the owner: only the owner can take back the run right every new function gives everyone.
REVOKE ALL ON FUNCTION commerce.mc_merge_people(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_merge_people(uuid, uuid) TO mc_api;

RESET ROLE;

-- +goose Down
DROP FUNCTION commerce.mc_merge_people(uuid, uuid);
REVOKE SELECT (customer_id), UPDATE (customer_id) ON commerce.consents FROM order_owner;
REVOKE UPDATE (customer_id) ON commerce.customer_visitors FROM order_owner;
REVOKE SELECT (list_kind, list_id, joined_at, told_at), UPDATE (customer_id, joined_at, told_at) ON commerce.list_joins FROM order_owner;
