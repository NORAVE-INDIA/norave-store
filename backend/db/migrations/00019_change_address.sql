-- Change the delivery address before packing (step 13b-2b). A shopper who typed a wrong address asks the team, and
-- Mission Control changes the order's own copy of the address while the order is still to pack. Once packed, the
-- sticker is printed with the old address, so the change is refused. The order's GSTIN stays; a new state must match
-- it. The step is written on the order's timeline with the reason, and the store emails the shopper the new address.

-- +goose Up
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address'));

-- Owned by order_owner, like the other order functions, so it is created as order_owner.
SET ROLE order_owner;

-- +goose StatementBegin
CREATE FUNCTION commerce.mc_change_address(p_order_id uuid, p_actor text, p_name text, p_phone text, p_line1 text,
                                           p_line2 text, p_landmark text, p_city text, p_state_code text,
                                           p_pincode text, p_note text, p_reason text, p_expected_version integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_order   commerce.orders%ROWTYPE;
    v_version integer;
BEGIN
    IF session_user <> 'mc_api' THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED', DETAIL = 'Only Mission Control changes an order address.';
    END IF;
    IF p_actor !~ '^mc:[0-9a-f-]{36}$' OR p_reason IS NULL OR pg_catalog.length(pg_catalog.btrim(p_reason)) NOT BETWEEN 3 AND 300 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT', DETAIL = 'A staff member and a reason of 3 to 300 letters.';
    END IF;
    SELECT * INTO v_order FROM commerce.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'NR007', MESSAGE = 'ORDER_NOT_FOUND', DETAIL = 'No order with that id.';
    END IF;
    IF p_expected_version IS NOT NULL AND p_expected_version <> v_order.version THEN
        RAISE EXCEPTION USING ERRCODE = 'NR006', MESSAGE = 'STALE_VERSION', DETAIL = 'The order changed since it was read.';
    END IF;
    IF v_order.status <> 'paid' THEN
        RAISE EXCEPTION USING ERRCODE = 'NR005', MESSAGE = 'INVALID_TRANSITION', DETAIL = 'The address is changed only before packing.';
    END IF;
    IF v_order.gstin IS NOT NULL AND pg_catalog.left(v_order.gstin, 2) <> p_state_code THEN
        RAISE EXCEPTION USING ERRCODE = 'NR062', MESSAGE = 'GSTIN_STATE', DETAIL = 'The order GSTIN is for another state.';
    END IF;
    -- The column checks (English letters, lengths, +91 mobile, 6 digit pincode) refuse anything malformed.
    UPDATE commerce.orders
    SET ship_name = p_name, ship_phone = p_phone, ship_line1 = p_line1, ship_line2 = NULLIF(p_line2, ''),
        ship_landmark = NULLIF(p_landmark, ''), ship_city = p_city, ship_state_code = p_state_code,
        ship_pincode = p_pincode, ship_note = NULLIF(p_note, ''), version = version + 1
    WHERE id = p_order_id RETURNING version INTO v_version;
    INSERT INTO commerce.order_events (order_id, from_status, to_status, actor, note)
    VALUES (p_order_id, 'paid', 'paid', p_actor, 'Address changed: ' || pg_catalog.btrim(p_reason));
    RETURN v_version;
END;
$$;
-- +goose StatementEnd

RESET ROLE;

REVOKE ALL ON FUNCTION commerce.mc_change_address(uuid, text, text, text, text, text, text, text, text, text, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_change_address(uuid, text, text, text, text, text, text, text, text, text, text, text, integer) TO mc_api;

-- +goose Down
DROP FUNCTION commerce.mc_change_address(uuid, text, text, text, text, text, text, text, text, text, text, text, integer);
DELETE FROM commerce.order_emails WHERE kind = 'address';
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking'));
