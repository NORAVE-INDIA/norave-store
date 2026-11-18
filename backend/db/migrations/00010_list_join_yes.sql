-- S8b-3 (owner decision, 18 Nov 2026). A signed in shopper who taps Notify me says yes to being told about that one
-- piece or collection only, not to emails in general: the yes is kept on the join itself. Agreeing to every new batch
-- stays the shopper's own choice (customers.contact_ok, "Email me when a new batch opens"). Mission Control tells and
-- downloads a list's people who agreed in general or said yes to that list.

-- +goose Up
ALTER TABLE commerce.list_joins ADD COLUMN told_ok boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE commerce.list_joins DROP COLUMN told_ok;
