-- The link in the On its way and new tracking emails (tracking step T3): /track/{order number}?k={key} opens the
-- parcel's progress on NORAVÉ's own page without signing in. The key is random, one per order, made when the first
-- of those emails is written, and shows only where the parcel is: never the address, the pieces' prices or the
-- invoice. Mission Control reads it for "See it as the shopper does".

-- +goose Up
CREATE TABLE commerce.track_links (
    order_id   uuid PRIMARY KEY REFERENCES commerce.orders (id),
    token      text NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{32,64}$'),
    created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE UPDATE, DELETE ON commerce.track_links FROM store_api;

-- +goose Down
DROP TABLE commerce.track_links;
