-- Reviews take up to five photos and need only a few words (owner, 11 Dec 2026): photos 4 and 5 are allowed, and
-- the words need 3 letters at least instead of 20 (the page never names the minimum).

-- +goose Up
ALTER TABLE commerce.reviews DROP CONSTRAINT reviews_body_check;
ALTER TABLE commerce.reviews ADD CONSTRAINT reviews_body_check CHECK (char_length(body) BETWEEN 3 AND 1000);
ALTER TABLE commerce.review_photos DROP CONSTRAINT review_photos_position_check;
ALTER TABLE commerce.review_photos ADD CONSTRAINT review_photos_position_check CHECK (position BETWEEN 1 AND 5);

-- +goose Down
-- Reviews written short meanwhile are kept; the old rule then holds only for new and changed ones.
DELETE FROM commerce.review_photos WHERE position > 3;
ALTER TABLE commerce.review_photos DROP CONSTRAINT review_photos_position_check;
ALTER TABLE commerce.review_photos ADD CONSTRAINT review_photos_position_check CHECK (position BETWEEN 1 AND 3);
ALTER TABLE commerce.reviews DROP CONSTRAINT reviews_body_check;
ALTER TABLE commerce.reviews ADD CONSTRAINT reviews_body_check CHECK (char_length(body) BETWEEN 20 AND 1000) NOT VALID;
