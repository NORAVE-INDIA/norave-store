-- +goose NO TRANSACTION
-- Mission Control's orders list (S9a-3) sorts by created_at then id, so a page never repeats or skips an order with
-- the same moment. The index carries both, replacing the created_at only one. Built and dropped concurrently so
-- checkout keeps writing orders while it runs; that cannot happen inside a transaction, hence NO TRANSACTION.

-- +goose Up
CREATE INDEX CONCURRENTLY IF NOT EXISTS orders_created_id_idx ON commerce.orders (created_at DESC, id DESC);
DROP INDEX CONCURRENTLY IF EXISTS commerce.orders_created_idx;

-- +goose Down
CREATE INDEX CONCURRENTLY IF NOT EXISTS orders_created_idx ON commerce.orders (created_at DESC);
DROP INDEX CONCURRENTLY IF EXISTS commerce.orders_created_id_idx;
