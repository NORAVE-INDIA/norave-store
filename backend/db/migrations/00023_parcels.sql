-- Where each parcel is (tracking step T2, TRACKING-PAGE-PLAN.md). Shiprocket tells the store every scan of a parcel
-- (its webhook, with an hourly check as a safety net); the store keeps the scans and the parcel's step in its own
-- words, so NORAVÉ's own tracking page can show them and a shopper never visits a courier's site. Orders themselves
-- are not touched: only Mission Control moves an order (delivered included).

-- +goose Up
CREATE TABLE commerce.parcels (
    order_id        uuid PRIMARY KEY REFERENCES commerce.orders (id),
    awb             text NOT NULL CHECK (length(awb) BETWEEN 1 AND 40),
    -- The step in our words: left_us, on_the_road, out_for_delivery, delivered, attention ("" until one is known).
    step            text NOT NULL DEFAULT '' CHECK (step IN ('', 'left_us', 'on_the_road', 'out_for_delivery', 'delivered', 'attention')),
    expected_by     timestamptz,
    -- The newest scan time applied, so an older update arriving late never moves the step back.
    latest_scan_at  timestamptz,
    last_tracked_at timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX parcels_awb_idx ON commerce.parcels (awb);

-- Every scan once. activity and the raw status are the courier's own words, for the team only; a shopper sees the
-- step and the city.
CREATE TABLE commerce.parcel_events (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id  uuid NOT NULL REFERENCES commerce.orders (id),
    -- The tracking number the scan was for: after a corrected number, only the new parcel's scans are shown.
    awb       text NOT NULL CHECK (length(awb) BETWEEN 1 AND 40),
    at        timestamptz NOT NULL,
    step      text NOT NULL CHECK (step IN ('', 'left_us', 'on_the_road', 'out_for_delivery', 'delivered', 'attention')),
    city      text NOT NULL DEFAULT '' CHECK (length(city) <= 80),
    activity  text NOT NULL DEFAULT '' CHECK (length(activity) <= 300),
    sr_status integer,
    CONSTRAINT parcel_events_once UNIQUE (order_id, awb, at, activity)
);
CREATE INDEX parcel_events_order_idx ON commerce.parcel_events (order_id, at DESC);

REVOKE DELETE ON commerce.parcels, commerce.parcel_events FROM store_api;
REVOKE UPDATE ON commerce.parcel_events FROM store_api;

-- +goose Down
DROP TABLE commerce.parcel_events;
DROP TABLE commerce.parcels;
