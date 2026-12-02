-- A shopper may give their own reason to cancel in a box of up to 200 letters (S10a1-2, owner 2 Dec 2026), besides
-- the reasons on the list.

-- +goose Up
ALTER TABLE commerce.cancel_requests DROP CONSTRAINT cancel_requests_reason_check;
ALTER TABLE commerce.cancel_requests ADD CONSTRAINT cancel_requests_reason_check CHECK (length(reason) <= 200);

-- +goose Down
UPDATE commerce.cancel_requests SET reason = left(reason, 60) WHERE length(reason) > 60;
ALTER TABLE commerce.cancel_requests DROP CONSTRAINT cancel_requests_reason_check;
ALTER TABLE commerce.cancel_requests ADD CONSTRAINT cancel_requests_reason_check CHECK (length(reason) <= 60);
