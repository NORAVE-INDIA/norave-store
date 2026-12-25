-- The store on a Home Screen (HS5, 26 Dec 2026): the last day a signed in shopper opened NORAVÉ as an app on each kind
-- of device, such as {"iphone": "2026-12-26"}, so the card that offers to add it stays away where it is already added.
-- Safari cannot tell the store that by itself. It sits on the profile, so deleting the account removes it with the row.
-- Plan: norave-workspace/08-strategy/tech/HOME-SCREEN-APP-PLAN.md.

-- +goose Up
ALTER TABLE commerce.customer_profiles
    ADD COLUMN home_app jsonb NOT NULL DEFAULT '{}'
        CONSTRAINT customer_profiles_home_app_check CHECK (jsonb_typeof(home_app) = 'object' AND pg_column_size(home_app) <= 400);

-- +goose Down
ALTER TABLE commerce.customer_profiles DROP COLUMN home_app;
