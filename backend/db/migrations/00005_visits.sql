-- S7c visits: one row per visit, and every event tied to its visit. Nothing here holds a name, phone, email or full
-- internet address. visitor_id is set only when the shopper allowed it in the notice; day_id is the day's own number
-- and is never joined to another day. Raw events are cleared after 90 days by the worker; visits stay.

-- +goose Up
CREATE TABLE analytics.visits (
    id            uuid PRIMARY KEY DEFAULT uuidv7(),
    visitor_id    text CHECK (visitor_id ~ '^[A-Za-z0-9_-]{16,64}$'),
    day_id        text NOT NULL CHECK (day_id ~ '^[A-Za-z0-9_.-]{16,80}$'),
    started_at    timestamptz NOT NULL DEFAULT now(),
    last_at       timestamptz NOT NULL DEFAULT now(),
    landing_path  text NOT NULL CHECK (length(landing_path) <= 300),
    last_path     text NOT NULL CHECK (length(last_path) <= 300),
    source        text NOT NULL CHECK (length(source) BETWEEN 1 AND 60),
    medium        text CHECK (length(medium) <= 100),
    campaign      text CHECK (length(campaign) <= 100),
    content       text CHECK (length(content) <= 100),
    term          text CHECK (length(term) <= 100),
    referrer_host text CHECK (length(referrer_host) <= 255),
    device        text NOT NULL CHECK (device IN ('phone', 'tablet', 'computer')),
    city          text CHECK (length(city) <= 100),
    region        text CHECK (length(region) <= 100),
    -- The visitor had come before (known only with Allow). Not named "returning", a reserved word in SQL.
    returning_visitor boolean NOT NULL DEFAULT false,
    consent       boolean NOT NULL DEFAULT false,
    pages         integer NOT NULL DEFAULT 0 CHECK (pages >= 0)
);
-- Visitors list (newest first), Live (recently active) and a visitor's earlier visits.
CREATE INDEX visits_started_idx ON analytics.visits (started_at DESC, id DESC);
CREATE INDEX visits_last_idx ON analytics.visits (last_at DESC);
CREATE INDEX visits_visitor_idx ON analytics.visits (visitor_id, started_at) WHERE visitor_id IS NOT NULL;

ALTER TABLE analytics.events ADD COLUMN visit_id uuid REFERENCES analytics.visits (id) ON DELETE CASCADE;
-- A visit's timeline, and the Live feed (newest events first).
CREATE INDEX events_visit_idx ON analytics.events (visit_id, occurred_at);
CREATE INDEX events_recent_idx ON analytics.events (occurred_at DESC, id DESC);

-- +goose Down
DROP INDEX analytics.events_recent_idx;
DROP INDEX analytics.events_visit_idx;
ALTER TABLE analytics.events DROP COLUMN visit_id;
DROP TABLE analytics.visits;
