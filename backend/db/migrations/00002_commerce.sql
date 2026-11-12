-- Commerce and analytics tables. Money is bigint paise. Orders are never deleted.

-- +goose Up
CREATE TABLE commerce.customers (
    id            uuid PRIMARY KEY DEFAULT uuidv7(),
    email         public.citext NOT NULL UNIQUE,
    full_name     text,
    phone         text,
    anonymised_at timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE commerce.order_number_seq START 1001;

CREATE TABLE commerce.orders (
    id             uuid PRIMARY KEY DEFAULT uuidv7(),
    number         text NOT NULL UNIQUE DEFAULT ('NRV-' || nextval('commerce.order_number_seq')),
    customer_id    uuid REFERENCES commerce.customers(id),
    email          public.citext NOT NULL,
    status         text NOT NULL DEFAULT 'pending_payment' CHECK (status IN
        ('pending_payment', 'paid', 'packed', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded')),
    subtotal_paise bigint NOT NULL DEFAULT 0 CHECK (subtotal_paise >= 0),
    shipping_paise bigint NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
    discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
    total_paise    bigint NOT NULL CHECK (total_paise >= 0),
    currency       text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    courier        text,
    awb            text,
    paid_at        timestamptz,
    shipped_at     timestamptz,
    delivered_at   timestamptz,
    cancelled_at   timestamptz,
    cancel_reason  text,
    version        integer NOT NULL DEFAULT 1,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX orders_status_created_idx ON commerce.orders (status, created_at DESC);
CREATE INDEX orders_customer_idx ON commerce.orders (customer_id);
CREATE INDEX orders_created_idx ON commerce.orders (created_at DESC);

-- A snapshot of what was bought, so later catalog edits never change an order.
CREATE TABLE commerce.order_lines (
    id               uuid PRIMARY KEY DEFAULT uuidv7(),
    order_id         uuid NOT NULL REFERENCES commerce.orders(id) ON DELETE RESTRICT,
    variant_id       uuid NOT NULL,
    reservation_id   uuid,
    product_name     text NOT NULL,
    sku              text NOT NULL,
    size             text NOT NULL DEFAULT '',
    colour           text NOT NULL DEFAULT '',
    image_key        text,
    unit_price_paise bigint NOT NULL CHECK (unit_price_paise > 0),
    quantity         integer NOT NULL CHECK (quantity BETWEEN 1 AND 10),
    line_total_paise bigint NOT NULL CHECK (line_total_paise = unit_price_paise * quantity),
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (order_id, variant_id)
);

CREATE INDEX order_lines_variant_idx ON commerce.order_lines (variant_id);

CREATE TABLE commerce.order_events (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id    uuid NOT NULL REFERENCES commerce.orders(id),
    from_status text,
    to_status   text NOT NULL,
    actor       text NOT NULL,
    note        text,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX order_events_order_idx ON commerce.order_events (order_id, created_at);

CREATE TABLE analytics.events (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        text NOT NULL,
    path        text,
    session_key text,
    props       jsonb NOT NULL DEFAULT '{}',
    occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX events_occurred_brin_idx ON analytics.events USING brin (occurred_at);

CREATE TABLE analytics.daily_rollups (
    day       date NOT NULL,
    metric    text NOT NULL,
    dimension text NOT NULL DEFAULT '',
    value     bigint NOT NULL,
    PRIMARY KEY (day, metric, dimension)
);

CREATE TRIGGER customers_touch_updated_at BEFORE UPDATE ON commerce.customers
    FOR EACH ROW EXECUTE FUNCTION commerce.touch_updated_at();
CREATE TRIGGER orders_touch_updated_at BEFORE UPDATE ON commerce.orders
    FOR EACH ROW EXECUTE FUNCTION commerce.touch_updated_at();

-- Orders are never deleted, and status, version, timestamps and fulfilment
-- change only through commerce.transition_order. The api role may edit only
-- what checkout fills in before payment, and order events only come from
-- transition_order.
REVOKE INSERT, UPDATE, DELETE ON commerce.order_events FROM store_api;
REVOKE UPDATE, DELETE ON commerce.orders, commerce.order_lines FROM store_api;
GRANT UPDATE (customer_id, email, subtotal_paise, shipping_paise, discount_paise, total_paise)
    ON commerce.orders TO store_api;
GRANT UPDATE (reservation_id) ON commerce.order_lines TO store_api;

-- transition_order runs as order_owner. Inserting into an identity column
-- needs no sequence privilege, so order_events gets only INSERT.
GRANT SELECT, UPDATE ON commerce.orders TO order_owner;
GRANT SELECT ON commerce.order_lines TO order_owner;
GRANT INSERT ON commerce.order_events TO order_owner;

-- +goose Down
DROP TABLE analytics.daily_rollups;
DROP TABLE analytics.events;
DROP TABLE commerce.order_events;
DROP TABLE commerce.order_lines;
DROP TABLE commerce.orders;
DROP SEQUENCE commerce.order_number_seq;
DROP TABLE commerce.customers;
