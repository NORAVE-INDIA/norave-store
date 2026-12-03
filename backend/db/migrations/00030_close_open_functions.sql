-- Opening check 2 (S14b, 3 Dec 2026): six order functions could be run by every database role, the store's
-- included, so anything signed in as the store could mark an order sent or delivered, correct its tracking, change
-- where it goes or move a batch's dispatch day. Their REVOKE in 00015, 00019 and 00020 ran as the migrator, which
-- cannot take back a right the functions' owner (order_owner) gave, and their GRANT to mc_api never landed either.
-- Done here as the owner: nobody may run them but Mission Control, and check_tracking only from inside them.

-- +goose Up
SET ROLE order_owner;
REVOKE EXECUTE ON FUNCTION commerce.check_tracking(uuid, text, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION commerce.mc_ship_order(uuid, text, text, text, text, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION commerce.mc_deliver_order(uuid, text, date, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION commerce.mc_correct_tracking(uuid, text, text, text, text, text, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION commerce.mc_change_address(uuid, text, text, text, text, text, text, text, text, text, text, text, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION commerce.mc_batch_new_date(uuid, text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_ship_order(uuid, text, text, text, text, integer) TO mc_api;
GRANT EXECUTE ON FUNCTION commerce.mc_deliver_order(uuid, text, date, integer) TO mc_api;
GRANT EXECUTE ON FUNCTION commerce.mc_correct_tracking(uuid, text, text, text, text, text, integer) TO mc_api;
GRANT EXECUTE ON FUNCTION commerce.mc_change_address(uuid, text, text, text, text, text, text, text, text, text, text, text, integer) TO mc_api;
GRANT EXECUTE ON FUNCTION commerce.mc_batch_new_date(uuid, text, date) TO mc_api;
RESET ROLE;

-- +goose Down
SET ROLE order_owner;
REVOKE EXECUTE ON FUNCTION commerce.mc_ship_order(uuid, text, text, text, text, integer) FROM mc_api;
REVOKE EXECUTE ON FUNCTION commerce.mc_deliver_order(uuid, text, date, integer) FROM mc_api;
REVOKE EXECUTE ON FUNCTION commerce.mc_correct_tracking(uuid, text, text, text, text, text, integer) FROM mc_api;
REVOKE EXECUTE ON FUNCTION commerce.mc_change_address(uuid, text, text, text, text, text, text, text, text, text, text, text, integer) FROM mc_api;
REVOKE EXECUTE ON FUNCTION commerce.mc_batch_new_date(uuid, text, date) FROM mc_api;
GRANT EXECUTE ON FUNCTION commerce.check_tracking(uuid, text, text, text) TO PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_ship_order(uuid, text, text, text, text, integer) TO PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_deliver_order(uuid, text, date, integer) TO PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_correct_tracking(uuid, text, text, text, text, text, integer) TO PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_change_address(uuid, text, text, text, text, text, text, text, text, text, text, text, integer) TO PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.mc_batch_new_date(uuid, text, date) TO PUBLIC;
RESET ROLE;
