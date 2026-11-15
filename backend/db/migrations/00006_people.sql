-- S7e Notify me and People. A person is a commerce.customers row: someone who gave a phone number or an email on a
-- Notify me list now, and on an order later. Their lists are list_joins. Events never hold a name, phone or email:
-- the only links from a person to what they did are the visit they joined on and, when they allowed it in the
-- notice, their visitor number. Removing a person deletes the row; their lists, one tap tokens and visitor links go
-- with it, and the visits and the day totals stay as they were.

-- +goose Up
ALTER TABLE commerce.customers
    ALTER COLUMN email DROP NOT NULL,
    -- Agreed to be contacted: a Notify me join says how the details are used, so sending it is agreeing.
    ADD COLUMN contact_ok boolean NOT NULL DEFAULT false,
    ADD COLUMN first_visit_id uuid REFERENCES analytics.visits (id) ON DELETE SET NULL,
    ADD CONSTRAINT customers_phone_format CHECK (phone IS NULL OR phone ~ '^\+91[6-9][0-9]{9}$'),
    ADD CONSTRAINT customers_has_contact CHECK (email IS NOT NULL OR phone IS NOT NULL OR anonymised_at IS NOT NULL);
CREATE UNIQUE INDEX customers_phone_key ON commerce.customers (phone) WHERE phone IS NOT NULL;

CREATE TABLE commerce.list_joins (
    id          uuid PRIMARY KEY DEFAULT uuidv7(),
    customer_id uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    -- A Mission Control product or collection. No foreign key: Mission Control owns those tables.
    list_kind   text NOT NULL CHECK (list_kind IN ('product', 'collection')),
    list_id     uuid NOT NULL,
    visit_id    uuid REFERENCES analytics.visits (id) ON DELETE SET NULL,
    joined_at   timestamptz NOT NULL DEFAULT now(),
    -- Set by Mission Control when the list is told (a batch opens). People who join after that stay untold.
    told_at     timestamptz,
    CONSTRAINT list_joins_once UNIQUE (customer_id, list_kind, list_id)
);
CREATE INDEX list_joins_list_idx ON commerce.list_joins (list_kind, list_id, joined_at DESC);
CREATE INDEX list_joins_joined_idx ON commerce.list_joins (joined_at DESC);

-- One tap after the first time: the shopper's browser keeps a random token in an HttpOnly cookie, and only its
-- SHA-256 is kept here.
CREATE TABLE commerce.customer_tokens (
    token_hash  bytea PRIMARY KEY CHECK (length(token_hash) = 32),
    customer_id uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL
);
CREATE INDEX customer_tokens_customer_idx ON commerce.customer_tokens (customer_id);
CREATE INDEX customer_tokens_expires_idx ON commerce.customer_tokens (expires_at);

-- A visitor number (set only with Allow in the notice) tied to the person who joined a list from that device.
CREATE TABLE commerce.customer_visitors (
    visitor_id  text PRIMARY KEY CHECK (visitor_id ~ '^[A-Za-z0-9_-]{16,64}$'),
    customer_id uuid NOT NULL REFERENCES commerce.customers (id) ON DELETE CASCADE,
    linked_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_visitors_customer_idx ON commerce.customer_visitors (customer_id);

-- Mission Control reads all of this (default privileges), marks lists as told and removes a person on request.
-- Removing cascades through the foreign keys above, which run as the table owner. A person with orders cannot be
-- deleted (orders keep their customer), so that path waits for checkout.
GRANT UPDATE (told_at) ON commerce.list_joins TO mc_api;
GRANT DELETE ON commerce.customers TO mc_api;
-- The one tap tokens are the store's alone.
REVOKE ALL ON commerce.customer_tokens FROM mc_api;

-- +goose Down
REVOKE DELETE ON commerce.customers FROM mc_api;
DROP TABLE commerce.customer_visitors;
DROP TABLE commerce.customer_tokens;
DROP TABLE commerce.list_joins;
DROP INDEX commerce.customers_phone_key;
ALTER TABLE commerce.customers
    DROP CONSTRAINT customers_has_contact,
    DROP CONSTRAINT customers_phone_format,
    DROP COLUMN first_visit_id,
    DROP COLUMN contact_ok,
    ALTER COLUMN email SET NOT NULL;
