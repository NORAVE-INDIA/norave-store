-- Help with this order (S10a1-3, ACCOUNT-FEATURES-PLAN item 4). A shopper opens a ticket on one of their own orders:
-- what happened and a message. It gets a number at once (T-1001, never reused) and an email, the acknowledgement the
-- E-Commerce Rules ask for within 48 hours; the team answers within the month. The ticket belongs to the order, not
-- the person, so it stays as a record when the account is deleted. Mission Control reads these tables and acts through
-- the store's signed internal calls (reply, note, close), so the store sends every email. Never deleted.

-- +goose Up
CREATE SEQUENCE commerce.ticket_number_seq START 1001;

CREATE TABLE commerce.order_tickets (
    id          uuid PRIMARY KEY DEFAULT uuidv7(),
    number      text NOT NULL UNIQUE DEFAULT ('T-' || nextval('commerce.ticket_number_seq')),
    order_id    uuid NOT NULL REFERENCES commerce.orders (id),
    topic       text NOT NULL CHECK (topic IN ('not_arrived', 'damaged', 'size', 'cancel_change', 'other')),
    -- open: waiting for the team; answered: the team replied; closed: settled, with its outcome.
    state       text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'answered', 'closed')),
    outcome     text NOT NULL DEFAULT '' CHECK (length(outcome) <= 500),
    opened_at   timestamptz NOT NULL DEFAULT now(),
    answered_at timestamptz,
    closed_at   timestamptz,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CHECK ((state = 'closed') = (closed_at IS NOT NULL))
);
CREATE INDEX order_tickets_order_idx ON commerce.order_tickets (order_id, opened_at DESC);
-- Mission Control's Complaints list: the oldest open first.
CREATE INDEX order_tickets_state_idx ON commerce.order_tickets (state, opened_at);

-- The conversation: the shopper's words, the team's replies, and the team's notes (never shown to the shopper).
CREATE TABLE commerce.ticket_messages (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id  uuid NOT NULL REFERENCES commerce.order_tickets (id),
    author     text NOT NULL CHECK (author IN ('shopper', 'team', 'note')),
    -- Who wrote it: mc: and the staff id for the team, "" for the shopper.
    actor      text NOT NULL DEFAULT '' CHECK (actor = '' OR actor ~ '^mc:[0-9a-f-]{36}$'),
    body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_messages_ticket_idx ON commerce.ticket_messages (ticket_id, id);
REVOKE UPDATE, DELETE ON commerce.ticket_messages FROM store_api;
REVOKE DELETE ON commerce.order_tickets FROM store_api;

-- The ticket emails are written down like every order email.
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed'));

-- +goose Down
DELETE FROM commerce.order_emails WHERE kind IN ('ticket_opened', 'ticket_reply', 'ticket_closed');
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept'));
DROP TABLE commerce.ticket_messages;
DROP TABLE commerce.order_tickets;
DROP SEQUENCE commerce.ticket_number_seq;
