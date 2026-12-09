-- Return or exchange (Phase 5b1, PHASE-5B-RETURNS-PLAN.md). On a delivered order, until the end of the seventh day
-- after delivery (IST), the shopper asks to return a damaged or wrong piece, with photos, or to exchange a piece for
-- another size once. The request gets a number at once (R-1001, never reused) and an email; Mission Control approves,
-- refuses, books the pickup and settles it (5b2 to 5b5) through the store's signed internal calls. The request belongs
-- to the order, so it stays as a record when the account is deleted. Never deleted.

-- +goose Up
CREATE SEQUENCE commerce.return_number_seq START 1001;

CREATE TABLE commerce.return_requests (
    id                uuid PRIMARY KEY DEFAULT uuidv7(),
    number            text NOT NULL UNIQUE DEFAULT ('R-' || nextval('commerce.return_number_seq')),
    order_id          uuid NOT NULL REFERENCES commerce.orders (id),
    -- asked: waiting for the team. The later steps are written by Mission Control (5b2 to 5b5).
    state             text NOT NULL DEFAULT 'asked' CHECK (state IN ('asked', 'approved', 'refused', 'pickup_booked',
                          'on_its_way', 'arrived', 'refunded', 'exchanged', 'called_off')),
    -- The id the exchange order will have (5b5), under which the new sizes are held; null when no piece changes size.
    exchange_order_id uuid UNIQUE,
    -- Why the team refused, in words the shopper reads.
    refuse_reason     text NOT NULL DEFAULT '' CHECK (length(refuse_reason) <= 500),
    asked_at          timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    closed_at         timestamptz,
    CHECK ((state IN ('refused', 'refunded', 'exchanged', 'called_off')) = (closed_at IS NOT NULL))
);
-- One request in progress per order.
CREATE UNIQUE INDEX return_requests_one_open_idx ON commerce.return_requests (order_id) WHERE closed_at IS NULL;
CREATE INDEX return_requests_order_idx ON commerce.return_requests (order_id, asked_at DESC);
-- Mission Control's Returns tab: the oldest waiting first.
CREATE INDEX return_requests_state_idx ON commerce.return_requests (state, asked_at);

-- The pieces of a request: which line, how many, why, and for another size the size asked for and its hold.
CREATE TABLE commerce.return_lines (
    id             uuid PRIMARY KEY DEFAULT uuidv7(),
    request_id     uuid NOT NULL REFERENCES commerce.return_requests (id),
    order_line_id  uuid NOT NULL REFERENCES commerce.order_lines (id),
    quantity       integer NOT NULL CHECK (quantity BETWEEN 1 AND 10),
    reason         text NOT NULL CHECK (reason IN ('damaged', 'wrong', 'size')),
    new_variant_id uuid,
    new_size       text NOT NULL DEFAULT '' CHECK (length(new_size) <= 40),
    -- The stock reservation holding the new size (catalog.hold_for_exchange), set by commerce.hold_return_sizes.
    hold_id        uuid,
    CHECK ((reason = 'size') = (new_variant_id IS NOT NULL)),
    UNIQUE (request_id, order_line_id),
    -- Two pieces of one request never ask for the same size: the hold is one per exchange order and size.
    UNIQUE (request_id, new_variant_id)
);
CREATE INDEX return_lines_order_line_idx ON commerce.return_lines (order_line_id);

-- The shopper's photos of a damaged or wrong piece: up to 4 per request, made smaller in the browser, checked again
-- on the server (only a JPEG that decodes). Kept here because the store writes to no file storage of its own.
CREATE TABLE commerce.return_photos (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id uuid NOT NULL REFERENCES commerce.return_requests (id),
    position   smallint NOT NULL CHECK (position BETWEEN 1 AND 4),
    image      bytea NOT NULL CHECK (octet_length(image) BETWEEN 100 AND 184320),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (request_id, position)
);
REVOKE UPDATE, DELETE ON commerce.return_photos FROM store_api;
REVOKE DELETE ON commerce.return_lines, commerce.return_requests FROM store_api;
GRANT SELECT, UPDATE ON commerce.return_requests, commerce.return_lines TO order_owner;

-- The return emails are written down like every order email.
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed', 'came_back', 'lost', 'return_asked'));

-- Holding the new sizes of a request just asked for, for up to 21 days, while the old piece comes back. Only
-- order_owner may hold stock that long (Mission Control's catalog.hold_for_exchange), so this step checks what the
-- store's own role cannot be trusted with: the request is waiting, its order delivered and inside the 7 days, and each
-- new size is the same piece in the same colour, on sale, for no more pieces than were bought. Runs inside the
-- store's transaction that writes the request, so a size that is gone undoes the whole request.
-- +goose StatementBegin
CREATE FUNCTION commerce.hold_return_sizes(p_request_id uuid) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_req  commerce.return_requests%ROWTYPE;
  v_line record;
  v_held integer := 0;
BEGIN
  SELECT * INTO v_req FROM commerce.return_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.state <> 'asked' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED', DETAIL = 'No waiting request has this id.';
  END IF;
  PERFORM 1 FROM commerce.orders o
   WHERE o.id = v_req.order_id AND o.status = 'delivered' AND o.delivered_at IS NOT NULL
     AND pg_catalog.now() < (((o.delivered_at AT TIME ZONE 'Asia/Kolkata')::date + 8)::timestamp AT TIME ZONE 'Asia/Kolkata');
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'NR070', MESSAGE = 'RETURN_CLOSED', DETAIL = 'The order is not delivered or its 7 days have passed.';
  END IF;

  FOR v_line IN
    SELECT rl.id, rl.quantity, rl.new_variant_id, ol.quantity AS bought, ol.variant_id AS old_variant,
           nv.product_id AS new_product, nv.colour AS new_colour, ov.product_id AS old_product, ov.colour AS old_colour
      FROM commerce.return_lines rl
      JOIN commerce.order_lines ol ON ol.id = rl.order_line_id AND ol.order_id = v_req.order_id
      LEFT JOIN catalog_public.variants_v1 nv ON nv.id = rl.new_variant_id
      LEFT JOIN catalog_public.variants_v1 ov ON ov.id = ol.variant_id
     WHERE rl.request_id = p_request_id AND rl.reason = 'size' AND rl.hold_id IS NULL
     ORDER BY rl.new_variant_id
  LOOP
    IF v_line.new_product IS NULL OR v_line.old_product IS NULL OR v_line.new_product <> v_line.old_product
       OR v_line.new_colour IS DISTINCT FROM v_line.old_colour OR v_line.new_variant_id = v_line.old_variant
       OR v_line.quantity > v_line.bought THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT',
        DETAIL = 'The new size must be another size of the same piece and colour, for no more pieces than were bought.';
    END IF;
    UPDATE commerce.return_lines
       SET hold_id = catalog.hold_for_exchange(v_req.exchange_order_id, v_line.new_variant_id, v_line.quantity, 21)
     WHERE id = v_line.id;
    v_held := v_held + 1;
  END LOOP;
  RETURN v_held;
END
$fn$;
-- +goose StatementEnd

-- Letting the held sizes go when a request is refused or called off. A hold already let go or used counts as done.
-- +goose StatementBegin
CREATE FUNCTION commerce.release_return_sizes(p_request_id uuid) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_req  commerce.return_requests%ROWTYPE;
  v_line record;
  v_done integer := 0;
BEGIN
  SELECT * INTO v_req FROM commerce.return_requests WHERE id = p_request_id;
  IF NOT FOUND OR v_req.state NOT IN ('refused', 'called_off') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED', DETAIL = 'Only a refused or called off request lets its sizes go.';
  END IF;
  FOR v_line IN SELECT hold_id FROM commerce.return_lines WHERE request_id = p_request_id AND hold_id IS NOT NULL LOOP
    IF catalog.release_stock(v_line.hold_id, v_req.exchange_order_id) THEN
      v_done := v_done + 1;
    END IF;
  END LOOP;
  RETURN v_done;
END
$fn$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION commerce.hold_return_sizes(uuid), commerce.release_return_sizes(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.hold_return_sizes(uuid), commerce.release_return_sizes(uuid) TO store_api;
ALTER FUNCTION commerce.hold_return_sizes(uuid) OWNER TO order_owner;
ALTER FUNCTION commerce.release_return_sizes(uuid) OWNER TO order_owner;

-- +goose Down
DROP FUNCTION commerce.release_return_sizes(uuid);
DROP FUNCTION commerce.hold_return_sizes(uuid);
DELETE FROM commerce.order_emails WHERE kind = 'return_asked';
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed', 'came_back', 'lost'));
DROP TABLE commerce.return_photos;
DROP TABLE commerce.return_lines;
DROP TABLE commerce.return_requests;
DROP SEQUENCE commerce.return_number_seq;
