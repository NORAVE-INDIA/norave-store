-- name: InsertInternalNonce :execrows
-- Zero rows inserted means this nonce was seen before, so the call is a replay.
INSERT INTO commerce.internal_nonces (nonce, key_id, expires_at)
VALUES ($1, $2, now() + interval '15 minutes')
ON CONFLICT (nonce) DO NOTHING;

-- name: InsertInternalEvent :execrows
-- Zero rows inserted means this event id already arrived (a retry).
INSERT INTO commerce.internal_events (event_id, event, entity, entity_id, entity_version, tags)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (event_id) DO NOTHING;

-- name: DeleteExpiredInternalNonces :execrows
-- Housekeeping after every accepted call. No row locks (store_api has no UPDATE right), the limit keeps it small.
DELETE FROM commerce.internal_nonces
WHERE nonce IN (
    SELECT n.nonce FROM commerce.internal_nonces n
    WHERE n.expires_at < now()
    ORDER BY n.expires_at
    LIMIT 500
);

-- name: DeleteOldInternalEvents :execrows
DELETE FROM commerce.internal_events
WHERE event_id IN (
    SELECT e.event_id FROM commerce.internal_events e
    WHERE e.received_at < now() - interval '30 days'
    ORDER BY e.received_at
    LIMIT 500
);
