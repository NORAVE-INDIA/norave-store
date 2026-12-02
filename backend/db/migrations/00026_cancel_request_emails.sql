-- The two cancellation request emails (S10a1-2), "we have your request" and "your order goes ahead", are written
-- down like every order email, so Mission Control shows the shopper was told and a failed send is tried again.

-- +goose Up
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date', 'cancel_requested', 'kept'));

-- +goose Down
DELETE FROM commerce.order_emails WHERE kind IN ('cancel_requested', 'kept');
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date'));
