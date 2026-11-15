-- S8a The bag without an account. A bag belongs to a browser: the browser keeps a random key in an HttpOnly cookie
-- and only its SHA-256 is kept here. A bag never holds a name, phone or email, and it holds no stock: stock is held
-- at checkout (S9a). Each line keeps room for later: options (S8d, such as initials) and piece_no (S8c, the batch
-- piece number). Bags not touched for 30 days are removed by the hourly job.

-- +goose Up
CREATE TABLE commerce.bags (
    id         uuid PRIMARY KEY DEFAULT uuidv7(),
    key_hash   bytea NOT NULL UNIQUE CHECK (length(key_hash) = 32),
    -- The visit the bag was last changed on, for Mission Control's bags left behind.
    visit_id   uuid REFERENCES analytics.visits (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX bags_expires_idx ON commerce.bags (expires_at);
CREATE INDEX bags_updated_idx ON commerce.bags (updated_at DESC);

CREATE TABLE commerce.bag_lines (
    id                uuid PRIMARY KEY DEFAULT uuidv7(),
    bag_id            uuid NOT NULL REFERENCES commerce.bags (id) ON DELETE CASCADE,
    -- A Mission Control variant. No foreign key: Mission Control owns the catalog; a variant that is gone shows as
    -- no longer available.
    variant_id        uuid NOT NULL,
    quantity          integer NOT NULL CHECK (quantity BETWEEN 1 AND 10),
    options           jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(options) = 'object'),
    piece_no          integer CHECK (piece_no > 0),
    -- The price when the piece was added, so the bag can say the price changed since.
    price_paise_added integer NOT NULL CHECK (price_paise_added >= 0),
    added_at          timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT bag_lines_once UNIQUE (bag_id, variant_id, options)
);
CREATE INDEX bag_lines_bag_idx ON commerce.bag_lines (bag_id, added_at);
CREATE INDEX bag_lines_variant_idx ON commerce.bag_lines (variant_id);

-- Mission Control reads bags for "bags left behind", never the key.
REVOKE ALL ON commerce.bags FROM mc_api;
GRANT SELECT (id, visit_id, created_at, updated_at, expires_at) ON commerce.bags TO mc_api;

-- +goose Down
DROP TABLE commerce.bag_lines;
DROP TABLE commerce.bags;
