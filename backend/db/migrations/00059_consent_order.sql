-- A yes to offers on the thank you page after an order (G2, 27 Dec 2026): its own place in the choice record, so
-- Mission Control says where the shopper said it. Plan: norave-workspace/08-strategy/tech/SHOPPER-GAPS-PLAN.md.

-- +goose Up
ALTER TABLE commerce.consents DROP CONSTRAINT consents_place_check;
ALTER TABLE commerce.consents ADD CONSTRAINT consents_place_check CHECK (place IN ('account', 'welcome', 'notify', 'signup', 'email', 'order'));

-- +goose Down
-- A yes said on the thank you page is kept, named as the account's.
UPDATE commerce.consents SET place = 'account' WHERE place = 'order';
ALTER TABLE commerce.consents DROP CONSTRAINT consents_place_check;
ALTER TABLE commerce.consents ADD CONSTRAINT consents_place_check CHECK (place IN ('account', 'welcome', 'notify', 'signup', 'email'));
