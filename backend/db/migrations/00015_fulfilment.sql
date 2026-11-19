-- Pack, dispatch and delivered (S10a1-1, step 13b-1). Mission Control makes these moves itself through
-- commerce.transition_order, which already allows them for mc_api. Three small functions add what that one cannot:
-- the tracking link kept on the order (so renaming a courier never breaks it), the day a parcel really arrived, and
-- correcting a tracking number while the parcel is on its way. The store only sends the shopper's emails, so the
-- order email kinds grow by three.

-- +goose Up
ALTER TABLE commerce.orders
    ADD COLUMN track_url text CHECK (track_url IS NULL OR (track_url ~ '^https://[^\s]+$' AND length(track_url) <= 400));
-- One live parcel per tracking number: the check in commerce.check_tracking reads this.
CREATE INDEX orders_awb_idx ON commerce.orders (lower(awb)) WHERE awb IS NOT NULL;

ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking'));

-- The functions below are owned by order_owner, like transition_order, so they are created as order_owner.
SET ROLE order_owner;

-- +goose StatementBegin
CREATE FUNCTION commerce.check_tracking(p_order_id uuid, p_courier text, p_awb text, p_track_url text)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF p_courier IS NULL OR pg_catalog.length(pg_catalog.btrim(p_courier)) NOT BETWEEN 1 AND 40
       OR p_awb IS NULL OR p_awb !~ '^[A-Za-z0-9-]{6,30}$'
       OR (p_track_url IS NOT NULL AND (p_track_url !~ '^https://[^\s]+$' OR pg_catalog.length(p_track_url) > 400)) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT',
            DETAIL = 'A courier, a tracking number of 6 to 30 letters and numbers, and an https tracking link if any.';
    END IF;
    IF EXISTS (SELECT 1 FROM commerce.orders o
               WHERE pg_catalog.lower(o.awb) = pg_catalog.lower(p_awb) AND o.id <> p_order_id AND o.status <> 'cancelled') THEN
        RAISE EXCEPTION USING ERRCODE = 'NR060', MESSAGE = 'TRACKING_IN_USE',
            DETAIL = 'Another order already has this tracking number.';
    END IF;
END;
$$;
-- +goose StatementEnd

-- Dispatch: packed to shipped with the courier, the tracking number and the tracking link.
-- +goose StatementBegin
CREATE FUNCTION commerce.mc_ship_order(p_order_id uuid, p_actor text, p_courier text, p_awb text, p_track_url text,
                                       p_expected_version integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_version integer;
BEGIN
    IF session_user <> 'mc_api' THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED', DETAIL = 'Only Mission Control dispatches orders.';
    END IF;
    PERFORM commerce.check_tracking(p_order_id, p_courier, p_awb, p_track_url);
    v_version := commerce.transition_order(p_order_id, 'shipped', p_actor, NULL, pg_catalog.btrim(p_courier), p_awb, p_expected_version);
    UPDATE commerce.orders SET track_url = p_track_url WHERE id = p_order_id;
    RETURN v_version;
END;
$$;
-- +goose StatementEnd

-- Delivered on a day: today or earlier, never before the day it left us (IST).
-- +goose StatementBegin
CREATE FUNCTION commerce.mc_deliver_order(p_order_id uuid, p_actor text, p_on date, p_expected_version integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_shipped timestamptz;
    v_today   date := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
    v_version integer;
BEGIN
    IF session_user <> 'mc_api' THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED', DETAIL = 'Only Mission Control marks orders delivered.';
    END IF;
    SELECT shipped_at INTO v_shipped FROM commerce.orders WHERE id = p_order_id;
    IF p_on IS NULL OR p_on > v_today OR (v_shipped IS NOT NULL AND p_on < (v_shipped AT TIME ZONE 'Asia/Kolkata')::date) THEN
        RAISE EXCEPTION USING ERRCODE = 'NR061', MESSAGE = 'BAD_DELIVERY_DAY',
            DETAIL = 'The day it arrived is today or earlier, and not before it left us.';
    END IF;
    v_version := commerce.transition_order(p_order_id, 'delivered', p_actor, NULL, NULL, NULL, p_expected_version);
    -- A day before today is kept as midday IST of that day; today keeps the moment it was marked.
    IF p_on < v_today THEN
        UPDATE commerce.orders SET delivered_at = (p_on + time '12:00') AT TIME ZONE 'Asia/Kolkata' WHERE id = p_order_id;
    END IF;
    RETURN v_version;
END;
$$;
-- +goose StatementEnd

-- A wrong tracking number fixed while the parcel is on its way: a new version and a line on the order's timeline.
-- +goose StatementBegin
CREATE FUNCTION commerce.mc_correct_tracking(p_order_id uuid, p_actor text, p_courier text, p_awb text, p_track_url text,
                                             p_note text, p_expected_version integer)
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
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED', DETAIL = 'Only Mission Control corrects tracking.';
    END IF;
    IF p_actor !~ '^mc:[0-9a-f-]{36}$' OR p_note IS NULL OR pg_catalog.length(pg_catalog.btrim(p_note)) NOT BETWEEN 3 AND 300 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT', DETAIL = 'A staff member and a reason of 3 to 300 letters.';
    END IF;
    SELECT * INTO v_order FROM commerce.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'NR007', MESSAGE = 'ORDER_NOT_FOUND', DETAIL = 'No order with that id.';
    END IF;
    IF p_expected_version IS NOT NULL AND p_expected_version <> v_order.version THEN
        RAISE EXCEPTION USING ERRCODE = 'NR006', MESSAGE = 'STALE_VERSION', DETAIL = 'The order changed since it was read.';
    END IF;
    IF v_order.status <> 'shipped' THEN
        RAISE EXCEPTION USING ERRCODE = 'NR005', MESSAGE = 'INVALID_TRANSITION', DETAIL = 'Tracking is corrected only while the parcel is on its way.';
    END IF;
    PERFORM commerce.check_tracking(p_order_id, p_courier, p_awb, p_track_url);
    UPDATE commerce.orders SET courier = pg_catalog.btrim(p_courier), awb = p_awb, track_url = p_track_url, version = version + 1
    WHERE id = p_order_id RETURNING version INTO v_version;
    INSERT INTO commerce.order_events (order_id, from_status, to_status, actor, note)
    VALUES (p_order_id, 'shipped', 'shipped', p_actor, 'Tracking corrected: ' || pg_catalog.btrim(p_note));
    RETURN v_version;
END;
$$;
-- +goose StatementEnd

RESET ROLE;

REVOKE ALL ON FUNCTION commerce.check_tracking(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.mc_ship_order(uuid, text, text, text, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.mc_deliver_order(uuid, text, date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.mc_correct_tracking(uuid, text, text, text, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_ship_order(uuid, text, text, text, text, integer) TO mc_api;
GRANT EXECUTE ON FUNCTION commerce.mc_deliver_order(uuid, text, date, integer) TO mc_api;
GRANT EXECUTE ON FUNCTION commerce.mc_correct_tracking(uuid, text, text, text, text, text, integer) TO mc_api;

-- +goose Down
DROP FUNCTION commerce.mc_correct_tracking(uuid, text, text, text, text, text, integer);
DROP FUNCTION commerce.mc_deliver_order(uuid, text, date, integer);
DROP FUNCTION commerce.mc_ship_order(uuid, text, text, text, text, integer);
DROP FUNCTION commerce.check_tracking(uuid, text, text, text);
DELETE FROM commerce.order_emails WHERE kind IN ('shipped', 'delivered', 'tracking');
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check CHECK (kind IN ('paid', 'unfilled', 'cancelled'));
DROP INDEX commerce.orders_awb_idx;
ALTER TABLE commerce.orders DROP COLUMN track_url;
