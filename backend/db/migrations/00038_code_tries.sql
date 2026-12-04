-- Guessing redeem codes (Phase 7, step 7b2, 5 Dec 2026). Each wrong code a network tries is noted, with nothing else,
-- so a day's wrong tries can be capped (30), whatever server answered; the minute limit lives in each server's memory
-- and alone would still allow thousands a day. The hourly job removes tries older than two days.
-- Plan: norave-workspace/08-strategy/tech/PHASE-7-CODES-PLAN.md.

-- +goose Up
CREATE TABLE commerce.code_tries (
    id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    network text NOT NULL CHECK (length(network) BETWEEN 1 AND 64),
    at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX code_tries_network_idx ON commerce.code_tries (network, at DESC);
CREATE INDEX code_tries_at_idx ON commerce.code_tries (at);
-- Mission Control has no use for them.
REVOKE ALL ON commerce.code_tries FROM mc_api;

-- +goose Down
DROP TABLE commerce.code_tries;
