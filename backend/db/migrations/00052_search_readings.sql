-- How the store read each search sent to it (owner, 11 Dec 2026): Mission Control's Shop search card counts how often
-- Groq read a search, how often the store's own rules answered and why, and the readings that went wrong (nothing
-- found, a chip the shopper closed). One row per search sent (a finished voice search, the search page, a chip
-- closed), never per key. No visit, account or address is kept with it, and the words lose phone numbers and emails
-- like the search event does. Kept six months like raw visit events, cleared by the hourly job. Grants come from the
-- default privileges in 00001: the store's api writes and clears it, Mission Control reads it.

-- +goose Up
CREATE TABLE analytics.search_readings (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    read_at     timestamptz NOT NULL DEFAULT now(),
    words       text        NOT NULL DEFAULT '' CHECK (char_length(words) <= 160),
    read_by     text        NOT NULL CHECK (read_by IN ('ai', 'words')),
    -- Groq was asked this time (false when the reading was remembered or the rules answered).
    groq_called boolean     NOT NULL DEFAULT false,
    -- Why the store's rules answered: no key, resting after a refusal, the minute's share used, a failed or slow
    -- answer, or an empty reading. Empty when Groq read it.
    fell_back   text        NOT NULL DEFAULT '' CHECK (fell_back IN ('', 'no_key', 'resting', 'minute_full', 'failed', 'empty')),
    model       text        NOT NULL DEFAULT '' CHECK (char_length(model) <= 100),
    duration_ms integer     NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    results     integer     NOT NULL DEFAULT 0 CHECK (results >= 0),
    -- What was read, as the chips show it, with "dropped": the wishes let go because nothing fitted them all.
    understood  jsonb       NOT NULL DEFAULT '{}'::jsonb,
    -- The chips the shopper closed before this search.
    closed      text[]      NOT NULL DEFAULT '{}'
);

-- Mission Control reads the newest first over a few days; the hourly clean up deletes the oldest.
CREATE INDEX search_readings_read_at_idx ON analytics.search_readings (read_at);

-- +goose Down
DROP TABLE analytics.search_readings;
