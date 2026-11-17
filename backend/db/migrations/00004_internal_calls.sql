-- Signed calls from Mission Control to the store (S5b). Two small tables:
-- nonces stop a captured request from being replayed, events remember which
-- change notices arrived so a retry is answered once. Both live in the shared
-- database so any number of store instances agree without keeping state.

-- +goose Up
CREATE TABLE commerce.internal_nonces (
    nonce      text PRIMARY KEY CHECK (length(nonce) BETWEEN 16 AND 64),
    key_id     text NOT NULL,
    expires_at timestamptz NOT NULL
);

CREATE INDEX internal_nonces_expires_idx ON commerce.internal_nonces (expires_at);

CREATE TABLE commerce.internal_events (
    event_id       uuid PRIMARY KEY,
    event          text NOT NULL,
    entity         text NOT NULL,
    entity_id      text NOT NULL,
    entity_version integer,
    tags           text[] NOT NULL,
    received_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX internal_events_received_idx ON commerce.internal_events (received_at DESC);

-- The store only adds and removes rows here. Nobody else needs them, so
-- Mission Control gets no read access either.
REVOKE UPDATE, TRUNCATE ON commerce.internal_nonces, commerce.internal_events FROM store_api;
REVOKE ALL ON commerce.internal_nonces, commerce.internal_events FROM mc_api;

-- +goose Down
DROP TABLE commerce.internal_events;
DROP TABLE commerce.internal_nonces;
