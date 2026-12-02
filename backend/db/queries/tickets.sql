-- Help with this order (S10a1-3): tickets on the shopper's own orders and their conversation.

-- name: OpenTicket :one
INSERT INTO commerce.order_tickets (order_id, topic) VALUES (sqlc.arg(order_id)::uuid, sqlc.arg(topic)::text)
RETURNING id, number;

-- name: AddTicketMessage :exec
INSERT INTO commerce.ticket_messages (ticket_id, author, actor, body)
VALUES (sqlc.arg(ticket_id)::uuid, sqlc.arg(author)::text, sqlc.arg(actor)::text, sqlc.arg(body)::text);

-- name: TicketsOpenedSince :one
-- How many tickets one shopper opened since a moment, across their orders, for the daily limit.
SELECT count(*)::int FROM commerce.order_tickets t JOIN commerce.orders o ON o.id = t.order_id
WHERE o.customer_id = sqlc.arg(customer_id)::uuid AND t.opened_at > sqlc.arg(since)::timestamptz;

-- name: OrderTickets :many
-- The tickets of one order, the newest first.
SELECT id, number, topic, state, outcome, opened_at, closed_at FROM commerce.order_tickets
WHERE order_id = sqlc.arg(order_id)::uuid
ORDER BY opened_at DESC;

-- name: OrderTicketMessages :many
-- The conversation of every ticket of one order as the shopper sees it: the team's notes are never shown.
SELECT m.ticket_id, m.author, m.body, m.created_at FROM commerce.ticket_messages m
JOIN commerce.order_tickets t ON t.id = m.ticket_id
WHERE t.order_id = sqlc.arg(order_id)::uuid AND m.author <> 'note'
ORDER BY m.id;

-- name: OrderTicketByNumber :one
SELECT id, state FROM commerce.order_tickets
WHERE order_id = sqlc.arg(order_id)::uuid AND number = sqlc.arg(number)::text;

-- name: TicketForTeam :one
SELECT t.order_id, t.number, t.state FROM commerce.order_tickets t WHERE t.id = sqlc.arg(id)::uuid;

-- name: SetTicketState :exec
-- open after the shopper writes, answered after the team replies, closed with its outcome.
UPDATE commerce.order_tickets
SET state = sqlc.arg(state)::text,
    answered_at = CASE WHEN sqlc.arg(state)::text = 'answered' THEN now() ELSE answered_at END,
    closed_at = CASE WHEN sqlc.arg(state)::text = 'closed' THEN now() ELSE NULL END,
    outcome = CASE WHEN sqlc.arg(state)::text = 'closed' THEN sqlc.arg(outcome)::text ELSE outcome END,
    updated_at = now()
WHERE id = sqlc.arg(id)::uuid;

-- name: TicketForMail :one
-- The ticket an order email is about: the one changed last, with its outcome and the team's latest reply.
SELECT t.number, t.outcome,
       COALESCE((SELECT m.body FROM commerce.ticket_messages m WHERE m.ticket_id = t.id AND m.author = 'team' ORDER BY m.id DESC LIMIT 1), '')::text AS reply
FROM commerce.order_tickets t
WHERE t.order_id = sqlc.arg(order_id)::uuid
ORDER BY t.updated_at DESC
LIMIT 1;
