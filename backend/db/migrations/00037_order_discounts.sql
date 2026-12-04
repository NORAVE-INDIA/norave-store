-- Redeem codes on orders (Phase 7, step 7b1, 5 Dec 2026). An order made with a code keeps the code (its id, so a
-- later rename never resets its count, and its text as used) and each line keeps its saving in whole rupees, never
-- below ₹1 a piece. line_total_paise stays price times quantity (the GST engine's price is before the discount); the
-- order's own total is checked against its parts. A code's uses are counted from these orders (not cancelled, returned
-- or refunded, and pending ones while their hold lasts), so every way an order ends gives its use back without a
-- write. Plan: norave-workspace/08-strategy/tech/PHASE-7-CODES-PLAN.md.

-- +goose Up
ALTER TABLE commerce.order_lines
    ADD COLUMN discount_paise bigint NOT NULL DEFAULT 0
        CONSTRAINT order_lines_discount CHECK (discount_paise >= 0 AND discount_paise % 100 = 0
            AND (discount_paise = 0 OR discount_paise <= line_total_paise - quantity * 100));

ALTER TABLE commerce.orders
    ADD COLUMN code_id uuid,
    ADD COLUMN code text CHECK (code IS NULL OR code ~ '^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$'),
    ADD CONSTRAINT orders_code_both CHECK ((code_id IS NULL) = (code IS NULL));
-- Every order today has no delivery charge and no discount, so this holds for all of them (checked on 5 Dec 2026).
ALTER TABLE commerce.orders
    ADD CONSTRAINT orders_total_adds_up CHECK (total_paise = subtotal_paise + shipping_paise - discount_paise) NOT VALID;
ALTER TABLE commerce.orders VALIDATE CONSTRAINT orders_total_adds_up;
-- A code's uses are counted by its id at every Pay.
CREATE INDEX orders_code_idx ON commerce.orders (code_id) WHERE code_id IS NOT NULL;

-- +goose Down
DROP INDEX commerce.orders_code_idx;
ALTER TABLE commerce.orders
    DROP CONSTRAINT orders_total_adds_up,
    DROP CONSTRAINT orders_code_both,
    DROP COLUMN code,
    DROP COLUMN code_id;
ALTER TABLE commerce.order_lines DROP COLUMN discount_paise;
