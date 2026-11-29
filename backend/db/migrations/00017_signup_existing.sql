-- Home page signup, part two (S6j P6 review). A signup by someone the store already knows (this browser's one tap
-- token, or a signed in shopper) is kept too, so the store may now set the signup page on an existing person, once:
-- the first page wins. signup_at is when they signed up, the day Mission Control's Every new batch list counts.
-- A typed contact that is already known still changes nothing, so nobody can sign up a stranger.

-- +goose Up
ALTER TABLE commerce.customers ADD COLUMN signup_at timestamptz;
UPDATE commerce.customers SET signup_at = created_at WHERE signup_page IS NOT NULL;
GRANT UPDATE (signup_page, signup_at) ON commerce.customers TO store_api;

-- +goose Down
REVOKE UPDATE (signup_page, signup_at) ON commerce.customers FROM store_api;
ALTER TABLE commerce.customers DROP COLUMN signup_at;
