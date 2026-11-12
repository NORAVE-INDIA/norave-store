-- The only way an order changes status. Runs as order_owner so it can call
-- Mission Control's stock functions, which only order_owner and store_api may run.
-- Who may do what is decided by the real login role (session_user, which stays
-- the caller inside SECURITY DEFINER), never by the actor text it passes:
--   store_api: actor 'store'; pending_payment to paid or cancelled, paid to cancelled
--   mc_api:    actor 'mc:<staff id>'; every move except to paid

-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION commerce.transition_order(
    p_order_id         uuid,
    p_to_status        text,
    p_actor            text,
    p_note             text DEFAULT NULL,
    p_courier          text DEFAULT NULL,
    p_awb              text DEFAULT NULL,
    p_expected_version integer DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_order   commerce.orders%ROWTYPE;
    v_line    record;
    v_allowed boolean;
    v_version integer;
    v_caller  text := session_user;
BEGIN
    IF p_order_id IS NULL OR p_to_status IS NULL OR p_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT',
            DETAIL = 'Order, status and actor are all required.';
    END IF;
    IF p_actor !~ '^(store|mc:[0-9a-f-]{36})$' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT',
            DETAIL = 'Actor must be store or mc: followed by a staff id.';
    END IF;

    IF v_caller = 'store_api' THEN
        IF p_actor <> 'store' THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED',
                DETAIL = 'The store acts only as store.';
        END IF;
    ELSIF v_caller = 'mc_api' THEN
        IF p_actor !~ '^mc:' THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED',
                DETAIL = 'Mission Control acts only as a staff member.';
        END IF;
    ELSE
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED',
            DETAIL = 'Only the store and Mission Control may change orders.';
    END IF;

    SELECT * INTO v_order FROM commerce.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'NR007', MESSAGE = 'ORDER_NOT_FOUND',
            DETAIL = 'No order with that id.';
    END IF;

    IF p_expected_version IS NOT NULL AND p_expected_version <> v_order.version THEN
        RAISE EXCEPTION USING ERRCODE = 'NR006', MESSAGE = 'STALE_VERSION',
            DETAIL = 'The order changed since it was read.';
    END IF;

    -- Same status again is a safe retry.
    IF v_order.status = p_to_status THEN
        RETURN v_order.version;
    END IF;

    v_allowed := CASE v_order.status
        WHEN 'pending_payment' THEN p_to_status IN ('paid', 'cancelled')
        WHEN 'paid'            THEN p_to_status IN ('packed', 'cancelled')
        WHEN 'packed'          THEN p_to_status IN ('shipped', 'cancelled')
        WHEN 'shipped'         THEN p_to_status IN ('delivered', 'returned')
        WHEN 'delivered'       THEN p_to_status = 'returned'
        WHEN 'returned'        THEN p_to_status = 'refunded'
        WHEN 'cancelled'       THEN p_to_status = 'refunded' AND v_order.paid_at IS NOT NULL
        ELSE false
    END;
    IF NOT coalesce(v_allowed, false) THEN
        RAISE EXCEPTION USING ERRCODE = 'NR005', MESSAGE = 'INVALID_TRANSITION',
            DETAIL = 'That status change is not allowed from the current status.';
    END IF;

    -- Only the store verifies payments, and the store makes no other moves
    -- than taking payment and a shopper's cancellation before packing.
    IF p_to_status = 'paid' AND v_caller <> 'store_api' THEN
        RAISE EXCEPTION USING ERRCODE = 'NR005', MESSAGE = 'INVALID_TRANSITION',
            DETAIL = 'Only the store can mark an order paid.';
    END IF;
    IF v_caller = 'store_api'
       AND NOT (v_order.status = 'pending_payment' AND p_to_status IN ('paid', 'cancelled'))
       AND NOT (v_order.status = 'paid' AND p_to_status = 'cancelled') THEN
        RAISE EXCEPTION USING ERRCODE = 'NR005', MESSAGE = 'INVALID_TRANSITION',
            DETAIL = 'The store may only take payment or cancel before packing.';
    END IF;

    IF p_to_status = 'shipped'
       AND (coalesce(pg_catalog.btrim(p_courier), '') = '' OR coalesce(pg_catalog.btrim(p_awb), '') = '') THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT',
            DETAIL = 'Courier and tracking number are required to ship.';
    END IF;

    -- Stock side effects. Lines are taken in variant order so two orders
    -- touching the same variants always lock them in the same order.
    FOR v_line IN
        SELECT reservation_id FROM commerce.order_lines
        WHERE order_id = p_order_id AND reservation_id IS NOT NULL
        ORDER BY variant_id
    LOOP
        IF p_to_status = 'paid' THEN
            PERFORM catalog.commit_stock(v_line.reservation_id, p_order_id);
        ELSIF p_to_status = 'cancelled' AND v_order.status = 'pending_payment' THEN
            PERFORM catalog.release_stock(v_line.reservation_id, p_order_id);
        ELSIF p_to_status = 'cancelled' THEN
            PERFORM catalog.restock_reservation(v_line.reservation_id, p_order_id, 'restock');
        ELSIF p_to_status = 'returned' THEN
            PERFORM catalog.restock_reservation(v_line.reservation_id, p_order_id, 'return');
        END IF;
    END LOOP;

    UPDATE commerce.orders SET
        status        = p_to_status,
        version       = version + 1,
        paid_at       = CASE WHEN p_to_status = 'paid' THEN pg_catalog.now() ELSE paid_at END,
        shipped_at    = CASE WHEN p_to_status = 'shipped' THEN pg_catalog.now() ELSE shipped_at END,
        courier       = CASE WHEN p_to_status = 'shipped' THEN p_courier ELSE courier END,
        awb           = CASE WHEN p_to_status = 'shipped' THEN p_awb ELSE awb END,
        delivered_at  = CASE WHEN p_to_status = 'delivered' THEN pg_catalog.now() ELSE delivered_at END,
        cancelled_at  = CASE WHEN p_to_status = 'cancelled' THEN pg_catalog.now() ELSE cancelled_at END,
        cancel_reason = CASE WHEN p_to_status = 'cancelled' THEN p_note ELSE cancel_reason END
    WHERE id = p_order_id
    RETURNING version INTO v_version;

    INSERT INTO commerce.order_events (order_id, from_status, to_status, actor, note)
    VALUES (p_order_id, v_order.status, p_to_status, p_actor, p_note);

    RETURN v_version;
END;
$$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION commerce.transition_order(uuid, text, text, text, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.transition_order(uuid, text, text, text, text, text, integer) TO mc_api, store_api;
ALTER FUNCTION commerce.transition_order(uuid, text, text, text, text, text, integer) OWNER TO order_owner;

-- +goose Down
-- The migrator may switch to order_owner but does not inherit its rights, so
-- the function is dropped as order_owner.
SET ROLE order_owner;
DROP FUNCTION commerce.transition_order(uuid, text, text, text, text, text, integer);
RESET ROLE;
