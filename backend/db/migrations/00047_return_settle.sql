-- Settling a return or exchange (Phase 5b5, PHASE-5B-RETURNS-PLAN.md). Once the pieces are back and checked, Mission
-- Control settles the request through the store's signed internal call, each piece one way: refunded (only what was
-- paid for it, a code's saving taken off), the new size sent, or a piece that came back not fine sent back to the
-- shopper. One save: the refund row, each piece's outcome, and for a new size or a piece sent back the exchange order
-- under the id its sizes are held for (nothing to pay, so packing, its invoice, dispatch and tracking run as for any
-- order). The shopper is emailed what happened to each piece.

-- +goose Up
ALTER TABLE commerce.return_requests DROP CONSTRAINT return_requests_state_check;
ALTER TABLE commerce.return_requests DROP CONSTRAINT return_requests_check;
ALTER TABLE commerce.return_requests
    -- settled: the pieces went different ways (some refunded, some sent).
    ADD CONSTRAINT return_requests_state_check CHECK (state IN ('asked', 'approved', 'refused', 'pickup_booked', 'on_its_way',
        'arrived', 'refunded', 'exchanged', 'settled', 'called_off')),
    ADD CONSTRAINT return_requests_closed_check CHECK ((state IN ('refused', 'refunded', 'exchanged', 'settled', 'called_off')) = (closed_at IS NOT NULL)),
    ADD COLUMN settled_by       text NOT NULL DEFAULT '' CHECK (settled_by = '' OR settled_by ~ '^mc:[0-9a-f-]{36}$'),
    -- Why a piece is sent back, in words the shopper reads.
    ADD COLUMN send_back_reason text NOT NULL DEFAULT '' CHECK (length(send_back_reason) <= 500);

ALTER TABLE commerce.return_lines
    ADD COLUMN outcome      text NOT NULL DEFAULT '' CHECK (outcome IN ('', 'refund', 'new_size', 'send_back')),
    -- What this piece's refund gives back: its share of what was paid for the line.
    ADD COLUMN refund_paise bigint NOT NULL DEFAULT 0 CHECK (refund_paise >= 0 AND (refund_paise = 0 OR outcome = 'refund'));

-- A piece of an exchange order that goes back to the shopper as it came (not fine): no stock moves and no invoice.
ALTER TABLE commerce.order_lines ADD COLUMN sent_back boolean NOT NULL DEFAULT false;

-- Refunds of some pieces: several on one payment, one per request. A refund of a whole order stays one per payment.
ALTER TABLE commerce.refunds ADD COLUMN return_id uuid REFERENCES commerce.return_requests (id);
DROP INDEX commerce.refunds_one_per_payment;
CREATE UNIQUE INDEX refunds_one_per_payment ON commerce.refunds (payment_id) WHERE return_id IS NULL AND status IN ('pending', 'processed');
CREATE UNIQUE INDEX refunds_one_per_return ON commerce.refunds (return_id) WHERE return_id IS NOT NULL AND status IN ('pending', 'processed');

ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed', 'came_back', 'lost', 'return_asked', 'return_refused', 'return_pickup',
                    'return_settled'));

-- Letting go of a size held for a piece that was settled another way (refunded, or sent back as it came). Only a
-- settled request's piece whose outcome is not the new size; a hold already let go counts as done.
-- +goose StatementBegin
CREATE FUNCTION commerce.release_settled_hold(p_line_id uuid) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  v_hold  uuid;
  v_order uuid;
BEGIN
  SELECT rl.hold_id, rr.exchange_order_id INTO v_hold, v_order
    FROM commerce.return_lines rl
    JOIN commerce.return_requests rr ON rr.id = rl.request_id
   WHERE rl.id = p_line_id AND rl.outcome IN ('refund', 'send_back') AND rr.state IN ('refunded', 'exchanged', 'settled');
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED', DETAIL = 'Only a settled piece not sent in its new size lets its size go.';
  END IF;
  IF v_hold IS NULL THEN
    RETURN false;
  END IF;
  RETURN catalog.release_stock(v_hold, v_order);
END
$fn$;
-- +goose StatementEnd
REVOKE ALL ON FUNCTION commerce.release_settled_hold(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.release_settled_hold(uuid) TO store_api;
ALTER FUNCTION commerce.release_settled_hold(uuid) OWNER TO order_owner;

-- +goose Down
DROP FUNCTION commerce.release_settled_hold(uuid);
DELETE FROM commerce.order_emails WHERE kind = 'return_settled';
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed', 'came_back', 'lost', 'return_asked', 'return_refused', 'return_pickup'));
DROP INDEX commerce.refunds_one_per_return;
DROP INDEX commerce.refunds_one_per_payment;
CREATE UNIQUE INDEX refunds_one_per_payment ON commerce.refunds (payment_id) WHERE status IN ('pending', 'processed');
ALTER TABLE commerce.refunds DROP COLUMN return_id;
ALTER TABLE commerce.order_lines DROP COLUMN sent_back;
ALTER TABLE commerce.return_lines DROP COLUMN refund_paise, DROP COLUMN outcome;
ALTER TABLE commerce.return_requests DROP COLUMN send_back_reason, DROP COLUMN settled_by,
    DROP CONSTRAINT return_requests_closed_check, DROP CONSTRAINT return_requests_state_check;
ALTER TABLE commerce.return_requests
    ADD CONSTRAINT return_requests_state_check CHECK (state IN ('asked', 'approved', 'refused', 'pickup_booked', 'on_its_way',
        'arrived', 'refunded', 'exchanged', 'called_off')),
    ADD CONSTRAINT return_requests_check CHECK ((state IN ('refused', 'refunded', 'exchanged', 'called_off')) = (closed_at IS NOT NULL));
