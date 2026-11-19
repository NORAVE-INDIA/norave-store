-- Every order email the store tries (order confirmed, could not be filled, cancelled and refunded) is written down
-- with how it went, so Mission Control can show on the order whether the shopper was told (S9a-3). The address is
-- not copied here; it is the order's own email. A record of what was sent: never changed or deleted by the app.

-- +goose Up
CREATE TABLE commerce.order_emails (
    id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id uuid NOT NULL REFERENCES commerce.orders (id),
    kind     text NOT NULL CHECK (kind IN ('paid', 'unfilled', 'cancelled')),
    status   text NOT NULL CHECK (status IN ('sent', 'failed', 'not_set_up')),
    at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_emails_order_idx ON commerce.order_emails (order_id, at);
REVOKE UPDATE, DELETE ON commerce.order_emails FROM store_api;

-- +goose Down
DROP TABLE commerce.order_emails;
