-- The side of the store a visit opened (H7b, 30 Dec 2026): men, women or both, by the pages it opened. Empty when it
-- opened neither (a piece for everyone, the bag) or came before the two sides opened. The shopper's saved choice is
-- never sent. Plan: norave-workspace/08-strategy/tech/WOMENS-STORE-PLAN.md, H7b.

-- +goose Up
ALTER TABLE analytics.visits ADD COLUMN side text CHECK (side IN ('men', 'women', 'both'));

-- Visits since the first one that opened her side, from the addresses kept with their steps. An address does not say who
-- a piece or a story is made for, so these few older days can miss a side; visits from here on do not.
UPDATE analytics.visits v SET side = CASE WHEN s.women AND s.men THEN 'both' WHEN s.women THEN 'women' ELSE 'men' END
  FROM (
    SELECT visit_id,
           bool_or(path = '/women' OR path LIKE '/women/%') AS women,
           bool_or(path IN ('/', '/shop', '/journal')) AS men
      FROM analytics.events
     WHERE name = 'page_view'
       AND occurred_at >= (SELECT min(occurred_at) FROM analytics.events WHERE name = 'page_view' AND (path = '/women' OR path LIKE '/women/%'))
     GROUP BY visit_id
  ) s
 WHERE s.visit_id = v.id AND (s.women OR s.men);

-- +goose Down
ALTER TABLE analytics.visits DROP COLUMN side;
