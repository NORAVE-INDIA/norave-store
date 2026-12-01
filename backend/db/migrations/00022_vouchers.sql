-- Receipt and refund vouchers (13c-4). Every NORAVE order is paid before it leaves, so GST asks for a receipt
-- voucher for the money (CGST Rule 50), and a refund voucher when that money goes back before any goods left
-- (Rule 51). The store numbers them in the same save that marks a real order paid or starts its refund: one series
-- per kind and financial year (April to March, IST), with no gaps and no repeats, and a voucher is never changed or
-- removed. Test orders never take a number. Mission Control reads them for the order page and GST returns.

-- +goose Up
CREATE TABLE commerce.voucher_counters (
    kind text NOT NULL CHECK (kind IN ('receipt', 'refund')),
    fy   text NOT NULL CHECK (fy ~ '^[0-9]{2}-[0-9]{2}$'),
    last integer NOT NULL CHECK (last BETWEEN 1 AND 99999),
    PRIMARY KEY (kind, fy)
);

CREATE TABLE commerce.vouchers (
    id           uuid PRIMARY KEY DEFAULT uuidv7(),
    kind         text NOT NULL CHECK (kind IN ('receipt', 'refund')),
    number       text NOT NULL UNIQUE CHECK (number ~ '^(RCT|RFD)-[0-9]{2}-[0-9]{2}-[0-9]{5}$'),
    fy           text NOT NULL CHECK (fy ~ '^[0-9]{2}-[0-9]{2}$'),
    seq          integer NOT NULL CHECK (seq BETWEEN 1 AND 99999),
    order_id     uuid NOT NULL REFERENCES commerce.orders (id),
    amount_paise bigint NOT NULL CHECK (amount_paise > 0),
    issued_on    date NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    -- Full payments and full refunds only, so one of each per order.
    CONSTRAINT vouchers_one_per_order UNIQUE (order_id, kind),
    CONSTRAINT vouchers_series_key UNIQUE (kind, fy, seq)
);
CREATE INDEX vouchers_issued_idx ON commerce.vouchers (issued_on, kind);

REVOKE UPDATE, DELETE ON commerce.vouchers FROM store_api;
REVOKE DELETE ON commerce.voucher_counters FROM store_api;

-- +goose StatementBegin
CREATE FUNCTION commerce.vouchers_append_only() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION USING ERRCODE = 'check_violation', MESSAGE = 'VOUCHER_LOCKED',
        DETAIL = 'A receipt or refund voucher is never changed or removed.';
END
$$;
-- +goose StatementEnd
CREATE TRIGGER vouchers_append_only BEFORE UPDATE OR DELETE ON commerce.vouchers
    FOR EACH ROW EXECUTE FUNCTION commerce.vouchers_append_only();

-- +goose StatementBegin
-- issue_voucher numbers the order's receipt or refund voucher and answers its number. A repeat answers the number
-- it already has, and a test order answers NULL. A refund voucher needs the order's receipt (Rule 51 refunds the
-- money a receipt was given for). It runs inside the caller's transaction: the counter row is locked until it ends.
CREATE FUNCTION commerce.issue_voucher(p_order_id uuid, p_kind text, p_amount_paise bigint) RETURNS text
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_number text;
    v_test   boolean;
    v_day    date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
    v_start  integer;
    v_fy     text;
    v_seq    integer;
BEGIN
    IF p_kind NOT IN ('receipt', 'refund') OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT', DETAIL = 'A voucher needs a kind and an amount.';
    END IF;
    SELECT is_test INTO v_test FROM commerce.orders WHERE id = p_order_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'NR007', MESSAGE = 'ORDER_NOT_FOUND', DETAIL = 'No order with that id.';
    END IF;
    IF v_test THEN
        RETURN NULL;
    END IF;
    SELECT number INTO v_number FROM commerce.vouchers WHERE order_id = p_order_id AND kind = p_kind;
    IF FOUND THEN
        RETURN v_number;
    END IF;
    IF p_kind = 'refund' AND NOT EXISTS (SELECT 1 FROM commerce.vouchers WHERE order_id = p_order_id AND kind = 'receipt') THEN
        RETURN NULL;
    END IF;

    v_start := extract(year FROM v_day)::integer - CASE WHEN extract(month FROM v_day) < 4 THEN 1 ELSE 0 END;
    v_fy := lpad((v_start % 100)::text, 2, '0') || '-' || lpad(((v_start + 1) % 100)::text, 2, '0');
    INSERT INTO commerce.voucher_counters AS c (kind, fy, last) VALUES (p_kind, v_fy, 1)
    ON CONFLICT (kind, fy) DO UPDATE SET last = c.last + 1
    RETURNING last INTO v_seq;
    v_number := CASE p_kind WHEN 'receipt' THEN 'RCT' ELSE 'RFD' END || '-' || v_fy || '-' || lpad(v_seq::text, 5, '0');
    INSERT INTO commerce.vouchers (kind, number, fy, seq, order_id, amount_paise, issued_on)
    VALUES (p_kind, v_number, v_fy, v_seq, p_order_id, p_amount_paise, v_day);
    RETURN v_number;
END
$$;
-- +goose StatementEnd
GRANT EXECUTE ON FUNCTION commerce.issue_voucher(uuid, text, bigint) TO store_api;

-- +goose Down
DROP FUNCTION commerce.issue_voucher(uuid, text, bigint);
DROP TABLE commerce.vouchers;
DROP FUNCTION commerce.vouchers_append_only();
DROP TABLE commerce.voucher_counters;
