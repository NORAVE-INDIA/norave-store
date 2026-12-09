-- The team's answer to a return or exchange request (Phase 5b2, PHASE-5B-RETURNS-PLAN.md). Mission Control approves
-- or refuses a waiting request through the store's signed internal call; the store writes who decided and when, and
-- emails the shopper a refusal with the team's reason (the held sizes go back on sale in the same transaction).

-- +goose Up
ALTER TABLE commerce.return_requests
    -- Who decided: 'mc:<team member id>', as on cancel requests; empty while nobody has.
    ADD COLUMN decided_by text NOT NULL DEFAULT '' CHECK (decided_by = '' OR decided_by ~ '^mc:[0-9a-f-]{36}$'),
    ADD COLUMN decided_at timestamptz;

ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed', 'came_back', 'lost', 'return_asked', 'return_refused'));

-- +goose Down
DELETE FROM commerce.order_emails WHERE kind = 'return_refused';
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept',
                    'ticket_opened', 'ticket_reply', 'ticket_closed', 'came_back', 'lost', 'return_asked'));
ALTER TABLE commerce.return_requests DROP COLUMN decided_at, DROP COLUMN decided_by;
