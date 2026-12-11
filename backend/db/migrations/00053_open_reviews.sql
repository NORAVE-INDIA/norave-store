-- Reviews from anyone signed in (owner, 11 Dec 2026): a shopper may review a piece from its page without having
-- bought it. Such a review has no order line (order_line_id and order_id are empty), shows the writer's name and
-- month but never "Verified buyer" or a size, and waits for the team like every review. One per person per piece.
-- When the same person later reviews the piece from an order they kept, that review takes the earlier one's place
-- (the row is given the order line), so a person never has two reviews of a piece and an earlier review never turns
-- verified on its own. The kept rule (order delivered, piece never sent back) only applies to buyers' reviews.

-- +goose Up
ALTER TABLE commerce.reviews ALTER COLUMN order_line_id DROP NOT NULL, ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE commerce.reviews ADD CONSTRAINT reviews_order_both CHECK ((order_line_id IS NULL) = (order_id IS NULL));
-- One review without an order per person per piece; the product page form finds it here to change it.
CREATE UNIQUE INDEX reviews_open_once ON commerce.reviews (customer_id, product_id) WHERE order_line_id IS NULL;

-- +goose Down
DELETE FROM commerce.reviews WHERE order_line_id IS NULL;
DROP INDEX commerce.reviews_open_once;
ALTER TABLE commerce.reviews DROP CONSTRAINT reviews_order_both;
ALTER TABLE commerce.reviews ALTER COLUMN order_line_id SET NOT NULL, ALTER COLUMN order_id SET NOT NULL;
