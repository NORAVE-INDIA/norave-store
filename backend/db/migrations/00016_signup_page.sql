-- Home page signup (S6j P6). A Notify me form for every new batch, not tied to one product or collection. A person
-- it makes keeps the address word of the page they signed up on ("home" for the home page), so Mission Control's
-- People can show them and where they came from. Typing details that are already known changes nothing, so a
-- signup never says whether someone was known.

-- +goose Up
ALTER TABLE commerce.customers
    ADD COLUMN signup_page text CHECK (signup_page IS NULL OR signup_page ~ '^[a-z0-9-]{1,120}$');

-- +goose Down
ALTER TABLE commerce.customers DROP COLUMN signup_page;
