-- One place for the rule "this piece went back" (Phase 8 review, 10 Dec 2026): a piece is in a return or exchange
-- that was not refused or called off. Returns (a piece goes back once), reviews (only a kept piece is reviewed and
-- shown) and Mission Control (the Reviews page, Demand, the review request email) all ask it here, so a new return
-- state changes one function, not nine queries.

-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION commerce.line_went_back(p_order_line_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
PARALLEL SAFE
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT EXISTS (SELECT 1 FROM commerce.return_lines rl JOIN commerce.return_requests rr ON rr.id = rl.request_id
                   WHERE rl.order_line_id = p_order_line_id AND rr.state NOT IN ('refused', 'called_off'));
$$;
-- +goose StatementEnd
REVOKE ALL ON FUNCTION commerce.line_went_back(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.line_went_back(uuid) TO store_api, mc_api;

-- +goose Down
DROP FUNCTION commerce.line_went_back(uuid);
