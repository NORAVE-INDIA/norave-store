-- A later batch date reaches its orders (step 13b-2c). Each order line keeps the batch's dispatch date from checkout,
-- so moving a batch later used to leave its orders with the old date: the shopper was never told and the To pack
-- queue called them late. Mission Control now calls this in the same transaction that moves the batch: every order
-- still to pay or to pack that holds the batch's pieces takes the new date on those lines; each paid one gets a line
-- on its timeline and is returned, so Mission Control asks the store to email that shopper once. A packed order never
-- holds such a batch: a batch takes a new date only before it arrives, and an order is packed only after.

-- +goose Up
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address', 'new_date'));

-- Owned by order_owner, like the other order functions, so it is created as order_owner.
SET ROLE order_owner;

-- +goose StatementBegin
CREATE FUNCTION commerce.mc_batch_new_date(p_batch_id uuid, p_actor text, p_dispatch_by date)
RETURNS TABLE (order_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF session_user <> 'mc_api' THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'NOT_ALLOWED', DETAIL = 'Only Mission Control moves a batch date.';
    END IF;
    IF p_actor !~ '^mc:[0-9a-f-]{36}$' OR p_dispatch_by IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ARGUMENT', DETAIL = 'A staff member and the new date.';
    END IF;
    RETURN QUERY
    WITH moved AS (
        -- Orders are locked in id order, so two moves at once never wait on each other in a circle.
        SELECT o.id, o.status FROM commerce.orders o
        WHERE o.status IN ('pending_payment', 'paid')
          AND EXISTS (SELECT 1 FROM commerce.order_lines l WHERE l.order_id = o.id AND l.batch_id = p_batch_id)
        ORDER BY o.id
        FOR UPDATE
    ), lines AS (
        UPDATE commerce.order_lines l SET dispatch_by = p_dispatch_by
        FROM moved m WHERE l.order_id = m.id AND l.batch_id = p_batch_id AND l.dispatch_by IS DISTINCT FROM p_dispatch_by
        RETURNING l.order_id
    ), paid AS (
        UPDATE commerce.orders o SET version = o.version + 1
        FROM moved m WHERE o.id = m.id AND m.status = 'paid' AND o.id IN (SELECT lines.order_id FROM lines)
        RETURNING o.id
    ), noted AS (
        -- order_owner writes the timeline but does not read it back, so the paid orders come from paid.
        INSERT INTO commerce.order_events (order_id, from_status, to_status, actor, note)
        SELECT paid.id, 'paid', 'paid', p_actor, 'New dispatch date: ' || pg_catalog.to_char(p_dispatch_by, 'FMDD Mon YYYY') || ', the batch runs late'
        FROM paid
    )
    SELECT paid.id FROM paid;
END;
$$;
-- +goose StatementEnd

RESET ROLE;

REVOKE ALL ON FUNCTION commerce.mc_batch_new_date(uuid, text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_batch_new_date(uuid, text, date) TO mc_api;

-- +goose Down
DROP FUNCTION commerce.mc_batch_new_date(uuid, text, date);
DELETE FROM commerce.order_emails WHERE kind = 'new_date';
ALTER TABLE commerce.order_emails DROP CONSTRAINT order_emails_kind_check;
ALTER TABLE commerce.order_emails ADD CONSTRAINT order_emails_kind_check
    CHECK (kind IN ('paid', 'unfilled', 'cancelled', 'shipped', 'delivered', 'tracking', 'address'));
