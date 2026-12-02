-- Cancellation requests (S10a1-2, owner choice 2 Dec 2026). A shopper's Cancel order on a paid order that is not
-- packed yet asks to cancel; the order stays paid and cannot be packed while the request is open. Owners and admins
-- accept it in Mission Control (the full refund goes) or mark that the shopper kept the order; the shopper can keep
-- it too. A request nobody acted on for 24 hours is accepted by the store's sweep, so the promise of a full refund
-- before dispatch always holds. Rows are never deleted: they are the history of what was asked and decided.

-- +goose Up
CREATE TABLE commerce.cancel_requests (
    id           uuid PRIMARY KEY DEFAULT uuidv7(),
    order_id     uuid NOT NULL REFERENCES commerce.orders (id),
    -- The shopper's reason in their words from the list on the store, or "" when none was given.
    reason       text NOT NULL DEFAULT '' CHECK (length(reason) <= 60),
    state        text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'accepted', 'kept')),
    requested_at timestamptz NOT NULL DEFAULT now(),
    decided_at   timestamptz,
    -- Who decided: store (accepted after 24 hours), shopper (kept it), or a team member.
    decided_by   text CHECK (decided_by ~ '^(store|shopper|mc:[0-9a-f-]{36})$'),
    -- The team's note when the shopper kept the order (for example after a call).
    note         text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
    CHECK ((state = 'open') = (decided_at IS NULL)),
    CHECK ((state = 'open') = (decided_by IS NULL))
);
-- One open request per order, so a double tap asks once.
CREATE UNIQUE INDEX cancel_requests_one_open ON commerce.cancel_requests (order_id) WHERE state = 'open';
-- The sweep's and Mission Control's list of open requests, oldest first.
CREATE INDEX cancel_requests_open_idx ON commerce.cancel_requests (requested_at) WHERE state = 'open';
CREATE INDEX cancel_requests_order_idx ON commerce.cancel_requests (order_id);
REVOKE DELETE ON commerce.cancel_requests FROM store_api;

-- +goose Down
DROP TABLE commerce.cancel_requests;
