-- commerce.mc_batch_new_date (00020) runs as order_owner, which could read order lines but not change them. It may
-- now change only the dispatch date of a line, nothing else.

-- +goose Up
GRANT UPDATE (dispatch_by) ON commerce.order_lines TO order_owner;

-- +goose Down
REVOKE UPDATE (dispatch_by) ON commerce.order_lines FROM order_owner;
