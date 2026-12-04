-- AI assistants as one visit source (Phase 2, step 2-5, 4 Dec 2026). Visits stored before the new rule came from
-- ChatGPT, Perplexity, Claude, Gemini or Copilot as google, other or their own tag; they move to source ai with the
-- assistant as medium, so days before and after the change compare fairly. Data only; it runs once with the release.

-- +goose Up
UPDATE analytics.visits SET source = 'ai', medium = a.assistant
  FROM (VALUES
    ('chatgpt.com', 'chatgpt'), ('chat.openai.com', 'chatgpt'), ('perplexity.ai', 'perplexity'), ('claude.ai', 'claude'),
    ('gemini.google.com', 'gemini'), ('bard.google.com', 'gemini'), ('copilot.microsoft.com', 'copilot')
  ) AS a (host, assistant)
 WHERE analytics.visits.source <> 'ai'
   AND (analytics.visits.referrer_host = a.host OR analytics.visits.referrer_host LIKE '%.' || a.host
        OR lower(analytics.visits.source) IN (a.host, a.assistant));

UPDATE analytics.visits SET source = 'ai', medium = 'chatgpt' WHERE lower(source) = 'openai';

-- +goose Down
-- Nothing to undo: the old split cannot be rebuilt, and the new rule keeps writing source ai.
SELECT 1;
