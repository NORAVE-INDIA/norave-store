-- name: GetVisitForJoin :one
-- The visit a batch says it belongs to, with what the join rule needs (the same day and a recent last_at).
SELECT id, day_id, last_at
FROM analytics.visits
WHERE id = $1;

-- name: HasEarlierVisit :one
-- True when this visitor number has been seen before (known only with Allow).
SELECT EXISTS (SELECT 1 FROM analytics.visits WHERE visitor_id = $1) AS earlier;

-- name: InsertVisit :one
INSERT INTO analytics.visits (
    visitor_id, day_id, started_at, last_at, landing_path, last_path, source, medium, campaign, content, term,
    referrer_host, device, city, region, returning_visitor, consent, pages
) VALUES (
    sqlc.narg(visitor_id), sqlc.arg(day_id), sqlc.arg(started_at), sqlc.arg(started_at), sqlc.arg(landing_path),
    sqlc.arg(landing_path), sqlc.arg(source), sqlc.narg(medium), sqlc.narg(campaign), sqlc.narg(content),
    sqlc.narg(term), sqlc.narg(referrer_host), sqlc.arg(device), sqlc.narg(city), sqlc.narg(region),
    sqlc.arg(returning_visitor), sqlc.arg(consent), 0
)
RETURNING id;

-- name: InsertVisitEvent :exec
-- One event of a batch. A batch is at most 50 and runs inside the visit's transaction.
INSERT INTO analytics.events (visit_id, name, path, props, occurred_at)
VALUES (sqlc.arg(visit_id), sqlc.arg(name), sqlc.arg(path), sqlc.arg(props)::jsonb, sqlc.arg(occurred_at));

-- name: TouchVisit :exec
-- Moves the visit's clock and last page forward and adds the new page views. A visit that opens the other side too is both.
UPDATE analytics.visits
SET last_at = GREATEST(last_at, sqlc.arg(last_at)::timestamptz),
    last_path = COALESCE(sqlc.narg(last_path)::text, last_path),
    pages = pages + sqlc.arg(pages)::int,
    side = CASE WHEN sqlc.narg(side)::text IS NULL THEN side
                WHEN side IS NULL OR side = sqlc.narg(side)::text THEN sqlc.narg(side)::text
                ELSE 'both' END
WHERE id = sqlc.arg(id);

-- name: DeleteOldEvents :execrows
-- Raw events are kept six months (EventKeepDays). Cleared in small batches so the table is never locked for long.
DELETE FROM analytics.events
WHERE id IN (
    SELECT e.id FROM analytics.events e
    WHERE e.occurred_at < sqlc.arg(before)::timestamptz
    ORDER BY e.id
    LIMIT 5000
);

-- name: RollupVisits :exec
INSERT INTO analytics.daily_rollups (day, metric, dimension, value)
SELECT sqlc.arg(day)::date, 'visits', '', count(*)
FROM analytics.visits
WHERE started_at >= sqlc.arg(from_at)::timestamptz AND started_at < sqlc.arg(to_at)::timestamptz
ON CONFLICT (day, metric, dimension) DO UPDATE SET value = EXCLUDED.value;

-- name: RollupVisitors :exec
INSERT INTO analytics.daily_rollups (day, metric, dimension, value)
SELECT sqlc.arg(day)::date, 'visitors', '', count(DISTINCT COALESCE(visitor_id, day_id))
FROM analytics.visits
WHERE started_at >= sqlc.arg(from_at)::timestamptz AND started_at < sqlc.arg(to_at)::timestamptz
ON CONFLICT (day, metric, dimension) DO UPDATE SET value = EXCLUDED.value;

-- name: RollupEventCount :exec
-- One number for the day from the events of one name: page_views and searches.
INSERT INTO analytics.daily_rollups (day, metric, dimension, value)
SELECT sqlc.arg(day)::date, sqlc.arg(metric)::text, '', count(*)
FROM analytics.events
WHERE name = sqlc.arg(event_name)::text
  AND occurred_at >= sqlc.arg(from_at)::timestamptz AND occurred_at < sqlc.arg(to_at)::timestamptz
ON CONFLICT (day, metric, dimension) DO UPDATE SET value = EXCLUDED.value;

-- name: RollupEventsBySlug :exec
-- Views per product or collection: the dimension is the slug.
INSERT INTO analytics.daily_rollups (day, metric, dimension, value)
SELECT sqlc.arg(day)::date, sqlc.arg(metric)::text, props ->> 'slug', count(*)
FROM analytics.events
WHERE name = sqlc.arg(event_name)::text
  AND occurred_at >= sqlc.arg(from_at)::timestamptz AND occurred_at < sqlc.arg(to_at)::timestamptz
  AND COALESCE(props ->> 'slug', '') <> ''
GROUP BY props ->> 'slug'
ON CONFLICT (day, metric, dimension) DO UPDATE SET value = EXCLUDED.value;

-- name: RollupVisitsBySource :exec
INSERT INTO analytics.daily_rollups (day, metric, dimension, value)
SELECT sqlc.arg(day)::date, 'source', source, count(*)
FROM analytics.visits
WHERE started_at >= sqlc.arg(from_at)::timestamptz AND started_at < sqlc.arg(to_at)::timestamptz
GROUP BY source
ON CONFLICT (day, metric, dimension) DO UPDATE SET value = EXCLUDED.value;

-- name: RollupVisitsByDevice :exec
INSERT INTO analytics.daily_rollups (day, metric, dimension, value)
SELECT sqlc.arg(day)::date, 'device', device, count(*)
FROM analytics.visits
WHERE started_at >= sqlc.arg(from_at)::timestamptz AND started_at < sqlc.arg(to_at)::timestamptz
GROUP BY device
ON CONFLICT (day, metric, dimension) DO UPDATE SET value = EXCLUDED.value;

-- name: RollupVisitsByCity :exec
INSERT INTO analytics.daily_rollups (day, metric, dimension, value)
SELECT sqlc.arg(day)::date, 'city', city, count(*)
FROM analytics.visits
WHERE started_at >= sqlc.arg(from_at)::timestamptz AND started_at < sqlc.arg(to_at)::timestamptz
  AND COALESCE(city, '') <> ''
GROUP BY city
ON CONFLICT (day, metric, dimension) DO UPDATE SET value = EXCLUDED.value;

-- name: InsertSearchReading :exec
-- One search the store was asked to read with Groq (Mission Control's Shop search card counts them). No visit is kept.
INSERT INTO analytics.search_readings (words, read_by, groq_called, fell_back, model, duration_ms, results, understood, closed)
VALUES (sqlc.arg(words), sqlc.arg(read_by), sqlc.arg(groq_called), sqlc.arg(fell_back), sqlc.arg(model), sqlc.arg(duration_ms),
        sqlc.arg(results), sqlc.arg(understood), sqlc.arg(closed)::text[]);

-- name: DeleteOldSearchReadings :execrows
-- Search readings are kept six months like raw events; an hour's readings are few, so one delete clears them.
DELETE FROM analytics.search_readings WHERE read_at < sqlc.arg(before)::timestamptz;
