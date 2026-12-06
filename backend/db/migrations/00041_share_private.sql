-- Share links (Phase 17, step 17c, 7 Dec 2026). Mission Control shows who opened each link, so it reads the openings,
-- never a code waiting to be typed or a viewer's key.
-- Plan: norave-workspace/08-strategy/tech/PHASE-17-SHARE-TOOLS-PLAN.md.

-- +goose Up
REVOKE ALL ON commerce.share_codes FROM mc_api;
REVOKE ALL ON commerce.share_views FROM mc_api;
GRANT SELECT (id, link_id, email, opened_at, last_seen_at, seconds, looks) ON commerce.share_views TO mc_api;

-- +goose Down
REVOKE ALL ON commerce.share_views FROM mc_api;
GRANT SELECT ON commerce.share_codes, commerce.share_views TO mc_api;
