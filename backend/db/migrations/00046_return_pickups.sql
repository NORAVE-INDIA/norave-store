-- The return pickup (Phase 5b3, PHASE-5B-RETURNS-PLAN.md). Mission Control books the pickup of an approved request
-- with Shiprocket, or types in one booked by hand, through the store's signed internal call; the store keeps the
-- courier, the tracking number and the pickup day on the request, moves it to pickup_booked and emails the shopper.
-- Shiprocket's tracking news for that number then moves it on: picked up or on the road is on_its_way, delivered to
-- us is arrived. After the pickup is booked the shopper can no longer call the request off.

-- +goose Up
ALTER TABLE commerce.return_requests
    ADD COLUMN pickup_courier    text NOT NULL DEFAULT '' CHECK (length(pickup_courier) <= 80),
    ADD COLUMN pickup_awb        text CHECK (length(pickup_awb) BETWEEN 1 AND 40),
    ADD COLUMN pickup_on         date,
    ADD COLUMN pickup_booked_at  timestamptz,
    -- The parcel's last step from Shiprocket (the store's own step words) and when it was last asked about, for the
    -- hourly check of return pickups with no news.
    ADD COLUMN pickup_step       text NOT NULL DEFAULT '' CHECK (length(pickup_step) <= 30),
    ADD COLUMN pickup_scan_at    timestamptz,
    ADD COLUMN pickup_checked_at timestamptz,
    ADD CONSTRAINT return_requests_pickup_whole CHECK ((pickup_awb IS NULL) = (pickup_booked_at IS NULL));
-- Shiprocket's news finds the request by its tracking number.
CREATE INDEX return_requests_pickup_awb_idx ON commerce.return_requests (lower(pickup_awb)) WHERE pickup_awb IS NOT NULL;

ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed', 'came_back', 'lost', 'return_asked', 'return_refused', 'return_pickup'));

-- +goose Down
DELETE FROM commerce.order_emails WHERE kind = 'return_pickup';
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed', 'came_back', 'lost', 'return_asked', 'return_refused'));
DROP INDEX commerce.return_requests_pickup_awb_idx;
ALTER TABLE commerce.return_requests DROP CONSTRAINT return_requests_pickup_whole,
    DROP COLUMN pickup_checked_at, DROP COLUMN pickup_scan_at, DROP COLUMN pickup_step, DROP COLUMN pickup_booked_at,
    DROP COLUMN pickup_on, DROP COLUMN pickup_awb, DROP COLUMN pickup_courier;
