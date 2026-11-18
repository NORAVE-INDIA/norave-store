-- S9a Checkout and payment. Plan: norave-workspace/08-strategy/tech/S9A-CHECKOUT-PLAN.md, addresses from
-- ACCOUNT-FEATURES-PLAN.md item 1.
--
-- Orders take a copy of the delivery address at Pay, so editing or removing a saved address never changes an
-- order, its packing slip or its invoice. Addresses are reached only through the functions below, which take the
-- shopper's own session hash (the S8b pattern): the store's login cannot read the table, and Mission Control sees
-- an address only as the copy on an order. Addresses are written in English letters (owner, 18 Nov 2026), so the
-- text columns accept printable ASCII only. Payments, refunds and provider events are records of money: never
-- deleted. Marking an order paid runs in the store's own transaction: transition_order(paid), the batch piece
-- numbers, the payment row and the bag, together or not at all.

-- +goose Up
ALTER TABLE commerce.orders
    ADD COLUMN ship_name       text CHECK (ship_name ~ '^[ -~]{1,80}$'),
    ADD COLUMN ship_phone      text CHECK (ship_phone ~ '^\+91[6-9][0-9]{9}$'),
    ADD COLUMN ship_line1      text CHECK (ship_line1 ~ '^[ -~]{1,120}$'),
    ADD COLUMN ship_line2      text CHECK (ship_line2 ~ '^[ -~]{1,120}$'),
    ADD COLUMN ship_landmark   text CHECK (ship_landmark ~ '^[ -~]{1,80}$'),
    ADD COLUMN ship_city       text CHECK (ship_city ~ '^[ -~]{1,60}$'),
    ADD COLUMN ship_state_code text CHECK (ship_state_code ~ '^[0-9]{2}$'),
    ADD COLUMN ship_pincode    text CHECK (ship_pincode ~ '^[1-9][0-9]{5}$'),
    ADD COLUMN ship_note       text CHECK (ship_note ~ '^[ -~]{1,200}$'),
    ADD COLUMN gstin           text CHECK (gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
    ADD COLUMN pay_engine      text CHECK (pay_engine IN ('simulator', 'razorpay')),
    ADD COLUMN pay_mode        text CHECK (pay_mode IN ('test', 'live')),
    ADD COLUMN is_test         boolean NOT NULL DEFAULT false,
    -- One per Pay tap, so a double tap or a retried request makes one order.
    ADD COLUMN idempotency_key text CHECK (length(idempotency_key) BETWEEN 16 AND 64),
    -- When the stock held for this order is let go if payment has not come.
    ADD COLUMN hold_expires_at timestamptz,
    ADD CONSTRAINT orders_gstin_state CHECK (gstin IS NULL OR left(gstin, 2) = ship_state_code),
    ADD CONSTRAINT orders_idempotency_key UNIQUE (customer_id, idempotency_key);

-- A pre-order line names its batch, the date promised when it was bought, and the piece numbers it holds once paid.
ALTER TABLE commerce.order_lines
    ADD COLUMN batch_id    uuid,
    ADD COLUMN dispatch_by date,
    ADD COLUMN piece_nos   integer[] CHECK (piece_nos IS NULL OR cardinality(piece_nos) BETWEEN 1 AND 10);
GRANT UPDATE (piece_nos) ON commerce.order_lines TO store_api;

CREATE TABLE commerce.addresses (
    id           uuid PRIMARY KEY DEFAULT uuidv7(),
    customer_id  uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    full_name    text NOT NULL CHECK (full_name ~ '^[ -~]{1,80}$'),
    phone        text NOT NULL CHECK (phone ~ '^\+91[6-9][0-9]{9}$'),
    line1        text NOT NULL CHECK (line1 ~ '^[ -~]{1,120}$'),
    line2        text CHECK (line2 ~ '^[ -~]{1,120}$'),
    landmark     text CHECK (landmark ~ '^[ -~]{1,80}$'),
    city         text NOT NULL CHECK (city ~ '^[ -~]{1,60}$'),
    state_code   text NOT NULL CHECK (state_code ~ '^[0-9]{2}$'),
    pincode      text NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'),
    note         text CHECK (note ~ '^[ -~]{1,200}$'),
    gstin        text CHECK (gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
    is_default   boolean NOT NULL DEFAULT false,
    last_used_at timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT addresses_gstin_state CHECK (gstin IS NULL OR left(gstin, 2) = state_code)
);
CREATE UNIQUE INDEX addresses_one_default ON commerce.addresses (customer_id) WHERE is_default;
CREATE INDEX addresses_customer_idx ON commerce.addresses (customer_id, created_at DESC);
CREATE TRIGGER addresses_touch_updated_at BEFORE UPDATE ON commerce.addresses
    FOR EACH ROW EXECUTE FUNCTION commerce.touch_updated_at();
REVOKE ALL ON commerce.addresses FROM store_api, mc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON commerce.addresses TO order_owner;

CREATE TABLE commerce.payments (
    id                  uuid PRIMARY KEY DEFAULT uuidv7(),
    order_id            uuid NOT NULL REFERENCES commerce.orders (id),
    engine              text NOT NULL CHECK (engine IN ('simulator', 'razorpay')),
    mode                text NOT NULL CHECK (mode IN ('test', 'live')),
    provider_order_id   text NOT NULL UNIQUE CHECK (length(provider_order_id) BETWEEN 1 AND 64),
    provider_payment_id text UNIQUE CHECK (length(provider_payment_id) BETWEEN 1 AND 64),
    amount_paise        bigint NOT NULL CHECK (amount_paise > 0),
    status              text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'captured', 'failed')),
    method              text CHECK (length(method) <= 32),
    failure_reason      text CHECK (length(failure_reason) <= 300),
    captured_at         timestamptz,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_order_idx ON commerce.payments (order_id, created_at DESC);
CREATE TRIGGER payments_touch_updated_at BEFORE UPDATE ON commerce.payments
    FOR EACH ROW EXECUTE FUNCTION commerce.touch_updated_at();

CREATE TABLE commerce.refunds (
    id                 uuid PRIMARY KEY DEFAULT uuidv7(),
    order_id           uuid NOT NULL REFERENCES commerce.orders (id),
    payment_id         uuid NOT NULL REFERENCES commerce.payments (id),
    amount_paise       bigint NOT NULL CHECK (amount_paise > 0),
    reason             text NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
    provider_refund_id text UNIQUE CHECK (length(provider_refund_id) BETWEEN 1 AND 64),
    status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
    actor              text NOT NULL CHECK (actor ~ '^(store|shopper|mc:[0-9a-f-]{36})$'),
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now()
);
-- Full refunds only for now: one live refund per payment, so a double tap never refunds twice.
CREATE UNIQUE INDEX refunds_one_per_payment ON commerce.refunds (payment_id) WHERE status IN ('pending', 'processed');
CREATE INDEX refunds_order_idx ON commerce.refunds (order_id);
CREATE TRIGGER refunds_touch_updated_at BEFORE UPDATE ON commerce.refunds
    FOR EACH ROW EXECUTE FUNCTION commerce.touch_updated_at();

-- Every provider event once: a replayed webhook finds its row and is ignored.
CREATE TABLE commerce.payment_events (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    engine      text NOT NULL CHECK (engine IN ('simulator', 'razorpay')),
    event_id    text NOT NULL CHECK (length(event_id) BETWEEN 1 AND 100),
    kind        text NOT NULL CHECK (length(kind) BETWEEN 1 AND 60),
    received_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT payment_events_once UNIQUE (engine, event_id)
);

REVOKE DELETE ON commerce.payments, commerce.refunds, commerce.payment_events FROM store_api;
REVOKE UPDATE ON commerce.payment_events FROM store_api;

-- The shopper's saved addresses, the default first, then the newest.
-- +goose StatementBegin
CREATE FUNCTION commerce.shopper_addresses(p_token_hash bytea)
RETURNS TABLE (id uuid, full_name text, phone text, line1 text, line2 text, landmark text, city text,
               state_code text, pincode text, note text, gstin text, is_default boolean, last_used_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT a.id, a.full_name, a.phone, a.line1, a.line2, a.landmark, a.city, a.state_code, a.pincode, a.note,
           a.gstin, a.is_default, a.last_used_at
    FROM commerce.addresses a
    WHERE a.customer_id = (SELECT s.customer_id FROM commerce.session_shopper(p_token_hash) s)
    ORDER BY a.is_default DESC, a.created_at DESC;
$$;
-- +goose StatementEnd

-- Adds (p_id NULL) or edits one of the shopper's own addresses and returns its id. NULL means not signed in.
-- The person's row is locked first, so the 20 address limit and the one default hold under parallel saves.
-- The first address becomes the default. Errors: ADDRESS_LIMIT, ADDRESS_NOT_FOUND (also for another person's id).
-- +goose StatementBegin
CREATE FUNCTION commerce.address_save(
    p_token_hash bytea, p_id uuid, p_full_name text, p_phone text, p_line1 text, p_line2 text, p_landmark text,
    p_city text, p_state_code text, p_pincode text, p_note text, p_gstin text, p_make_default boolean
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_customer uuid;
    v_id       uuid;
    v_count    integer;
BEGIN
    SELECT s.customer_id INTO v_customer FROM commerce.session_shopper(p_token_hash) s;
    IF v_customer IS NULL THEN
        RETURN NULL;
    END IF;
    PERFORM 1 FROM commerce.customers c WHERE c.id = v_customer FOR UPDATE;

    IF p_id IS NULL THEN
        SELECT count(*) INTO v_count FROM commerce.addresses a WHERE a.customer_id = v_customer;
        IF v_count >= 20 THEN
            RAISE EXCEPTION USING ERRCODE = 'NR050', MESSAGE = 'ADDRESS_LIMIT', DETAIL = 'At most 20 addresses.';
        END IF;
        IF coalesce(p_make_default, false) OR v_count = 0 THEN
            UPDATE commerce.addresses a SET is_default = false WHERE a.customer_id = v_customer AND a.is_default;
        END IF;
        INSERT INTO commerce.addresses (customer_id, full_name, phone, line1, line2, landmark, city, state_code,
                                        pincode, note, gstin, is_default)
        VALUES (v_customer, p_full_name, p_phone, p_line1, p_line2, p_landmark, p_city, p_state_code, p_pincode,
                p_note, p_gstin, coalesce(p_make_default, false) OR v_count = 0)
        RETURNING commerce.addresses.id INTO v_id;
        RETURN v_id;
    END IF;

    PERFORM 1 FROM commerce.addresses a WHERE a.id = p_id AND a.customer_id = v_customer;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'NR051', MESSAGE = 'ADDRESS_NOT_FOUND', DETAIL = 'No such address.';
    END IF;
    IF coalesce(p_make_default, false) THEN
        UPDATE commerce.addresses a SET is_default = false
        WHERE a.customer_id = v_customer AND a.is_default AND a.id <> p_id;
    END IF;
    UPDATE commerce.addresses a
    SET full_name = p_full_name, phone = p_phone, line1 = p_line1, line2 = p_line2, landmark = p_landmark,
        city = p_city, state_code = p_state_code, pincode = p_pincode, note = p_note, gstin = p_gstin,
        is_default = a.is_default OR coalesce(p_make_default, false)
    WHERE a.id = p_id;
    RETURN p_id;
END;
$$;
-- +goose StatementEnd

-- Removes one of the shopper's own addresses. Orders keep their own copy. Answers false when signed out or when
-- the address is not theirs. Removing the default leaves none: checkout then picks the last one used.
-- +goose StatementBegin
CREATE FUNCTION commerce.address_delete(p_token_hash bytea, p_id uuid)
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
    DELETE FROM commerce.addresses a WHERE a.id = p_id AND a.customer_id = v_customer;
    RETURN FOUND;
END;
$$;
-- +goose StatementEnd

-- Marks an address used (checkout picked it), so the most recently used comes first when there is no default.
-- +goose StatementBegin
CREATE FUNCTION commerce.address_used(p_token_hash bytea, p_id uuid)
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
    UPDATE commerce.addresses a SET last_used_at = now() WHERE a.id = p_id AND a.customer_id = v_customer;
    RETURN FOUND;
END;
$$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION commerce.shopper_addresses(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.address_save(bytea, uuid, text, text, text, text, text, text, text, text, text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.address_delete(bytea, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION commerce.address_used(bytea, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.shopper_addresses(bytea) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.address_save(bytea, uuid, text, text, text, text, text, text, text, text, text, text, boolean) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.address_delete(bytea, uuid) TO store_api;
GRANT EXECUTE ON FUNCTION commerce.address_used(bytea, uuid) TO store_api;
ALTER FUNCTION commerce.shopper_addresses(bytea) OWNER TO order_owner;
ALTER FUNCTION commerce.address_save(bytea, uuid, text, text, text, text, text, text, text, text, text, text, boolean) OWNER TO order_owner;
ALTER FUNCTION commerce.address_delete(bytea, uuid) OWNER TO order_owner;
ALTER FUNCTION commerce.address_used(bytea, uuid) OWNER TO order_owner;

-- Anonymising a person with orders removes these rows directly instead of through the cascade.
GRANT DELETE ON commerce.sign_ins, commerce.list_joins, commerce.bags TO order_owner;
-- A delete that picks rows by person also needs to read that column.
GRANT SELECT (customer_id) ON commerce.sign_ins, commerce.list_joins, commerce.bags TO order_owner;

-- The two functions below are owned by order_owner, so they are replaced as order_owner.
SET ROLE order_owner;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.transition_order(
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

    -- A cancelled order gives its pre-order piece numbers back to the batch (S9a), so the next shopper can have them.
    IF p_to_status = 'cancelled' THEN
        PERFORM catalog.free_batch_pieces(p_order_id);
    END IF;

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

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.delete_shopper(p_token_hash bytea, p_email text)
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
        -- Orders are kept for GST (72 months), so a person with orders is anonymised instead: everything that
        -- names or reaches them is removed, and the orders keep only their own copy of the delivery address.
        DELETE FROM commerce.addresses a WHERE a.customer_id = v_customer;
        DELETE FROM commerce.shopper_sessions s WHERE s.customer_id = v_customer;
        DELETE FROM commerce.customer_identities i WHERE i.customer_id = v_customer;
        DELETE FROM commerce.customer_passwords p WHERE p.customer_id = v_customer;
        DELETE FROM commerce.sign_ins s WHERE s.customer_id = v_customer;
        DELETE FROM commerce.list_joins j WHERE j.customer_id = v_customer;
        DELETE FROM commerce.customer_tokens t WHERE t.customer_id = v_customer;
        DELETE FROM commerce.customer_visitors v WHERE v.customer_id = v_customer;
        DELETE FROM commerce.bags b WHERE b.customer_id = v_customer;
        UPDATE commerce.customers c
        SET email = ('anonymised-' || c.id::text || '@deleted.invalid')::public.citext,
            full_name = NULL, phone = NULL, photo_url = NULL, first_visit_id = NULL,
            contact_ok = false, contact_ok_at = now(), anonymised_at = now()
        WHERE c.id = v_customer;
        RETURN 'anonymised';
    END IF;
    DELETE FROM commerce.customers c WHERE c.id = v_customer;
    RETURN 'deleted';
END;
$$;
-- +goose StatementEnd

RESET ROLE;

-- +goose Down
SET ROLE order_owner;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION commerce.delete_shopper(p_token_hash bytea, p_email text)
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
CREATE OR REPLACE FUNCTION commerce.transition_order(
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

DROP FUNCTION commerce.address_used(bytea, uuid);
DROP FUNCTION commerce.address_delete(bytea, uuid);
DROP FUNCTION commerce.address_save(bytea, uuid, text, text, text, text, text, text, text, text, text, text, boolean);
DROP FUNCTION commerce.shopper_addresses(bytea);
RESET ROLE;

REVOKE DELETE ON commerce.sign_ins, commerce.list_joins, commerce.bags FROM order_owner;
REVOKE SELECT (customer_id) ON commerce.sign_ins, commerce.list_joins, commerce.bags FROM order_owner;
DROP TABLE commerce.payment_events;
DROP TABLE commerce.refunds;
DROP TABLE commerce.payments;
DROP TABLE commerce.addresses;
REVOKE UPDATE (piece_nos) ON commerce.order_lines FROM store_api;
ALTER TABLE commerce.order_lines DROP COLUMN piece_nos, DROP COLUMN dispatch_by, DROP COLUMN batch_id;
ALTER TABLE commerce.orders
    DROP CONSTRAINT orders_idempotency_key,
    DROP CONSTRAINT orders_gstin_state,
    DROP COLUMN hold_expires_at, DROP COLUMN idempotency_key, DROP COLUMN is_test, DROP COLUMN pay_mode,
    DROP COLUMN pay_engine, DROP COLUMN gstin, DROP COLUMN ship_note, DROP COLUMN ship_pincode,
    DROP COLUMN ship_state_code, DROP COLUMN ship_city, DROP COLUMN ship_landmark, DROP COLUMN ship_line2,
    DROP COLUMN ship_line1, DROP COLUMN ship_phone, DROP COLUMN ship_name;
