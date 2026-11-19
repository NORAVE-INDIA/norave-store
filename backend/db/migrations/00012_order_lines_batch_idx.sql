-- A batch's orders in Mission Control (S9a-3) and calling off a batch with its refunds look up order lines by batch.
-- Only pre-order lines have a batch, so the index leaves the rest out.

-- +goose Up
CREATE INDEX order_lines_batch_idx ON commerce.order_lines (batch_id) WHERE batch_id IS NOT NULL;

-- +goose Down
DROP INDEX commerce.order_lines_batch_idx;
