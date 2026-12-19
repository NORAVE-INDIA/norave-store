-- How it fits, from buyers (U5, 19 Dec 2026): a buyer reviewing a piece with sizes may say how it fitted. Only a
-- buyer's review (with an order line) of a sized piece carries one; the store's service checks that, the table only
-- the words. '' is no answer.

-- +goose Up
ALTER TABLE commerce.reviews ADD COLUMN fit text NOT NULL DEFAULT ''
    CONSTRAINT reviews_fit_check CHECK (fit IN ('', 'small', 'true', 'large'));

-- +goose Down
ALTER TABLE commerce.reviews DROP COLUMN fit;
