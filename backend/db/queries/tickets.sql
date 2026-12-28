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
-- Locked, so a shopper's answer and the team's close never pass each other.
SELECT id, state FROM commerce.order_tickets
WHERE order_id = sqlc.arg(order_id)::uuid AND number = sqlc.arg(number)::text
FOR UPDATE;

-- name: TicketForTeam :one
SELECT t.order_id, t.number, t.state FROM commerce.order_tickets t WHERE t.id = sqlc.arg(id)::uuid
FOR UPDATE;

-- name: LockShopperTickets :exec
-- One new ticket at a time per shopper, across all their orders, so the daily limit holds under quick taps.
SELECT pg_advisory_xact_lock(hashtextextended('tickets:' || sqlc.arg(customer_id)::uuid::text, 0));

-- name: LockAskerTickets :exec
-- One new question at a time per email, so the daily limit holds under quick taps.
SELECT pg_advisory_xact_lock(hashtextextended('questions:' || lower(sqlc.arg(email)::text), 0));

-- name: QuestionsAskedSince :one
-- How many questions one email asked since a moment, for the daily limit.
SELECT count(*)::int FROM commerce.order_tickets
WHERE order_id IS NULL AND email = sqlc.arg(email)::text::public.citext AND opened_at > sqlc.arg(since)::timestamptz;

-- name: OpenQuestion :one
-- A question from the contact page: a ticket with the asker's name and email and no order.
INSERT INTO commerce.order_tickets (topic, name, email)
VALUES ('question', sqlc.arg(name)::text, sqlc.arg(email)::text::public.citext)
RETURNING id, number;

-- name: QuestionForMail :one
-- A question for its email: the asker, the outcome and the team's latest reply.
SELECT t.number, t.name, COALESCE(t.email::text, '')::text AS email, t.outcome,
       COALESCE((SELECT m.body FROM commerce.ticket_messages m WHERE m.ticket_id = t.id AND m.author = 'team' ORDER BY m.id DESC LIMIT 1), '')::text AS reply
FROM commerce.order_tickets t WHERE t.id = sqlc.arg(id)::uuid AND t.order_id IS NULL;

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
-- The ticket an order email is about, by its kind: the one opened last, the one with the team's latest reply, or the
-- one closed last, with its outcome and the team's latest reply. The email is written a moment after the step, so
-- another ticket of the order changing meanwhile never takes its place.
SELECT t.number, t.outcome,
       COALESCE((SELECT m.body FROM commerce.ticket_messages m WHERE m.ticket_id = t.id AND m.author = 'team' ORDER BY m.id DESC LIMIT 1), '')::text AS reply
FROM commerce.order_tickets t
WHERE t.order_id = sqlc.arg(order_id)::uuid
ORDER BY CASE sqlc.arg(kind)::text
           WHEN 'ticket_opened' THEN t.opened_at
           WHEN 'ticket_closed' THEN t.closed_at
           ELSE (SELECT max(m.created_at) FROM commerce.ticket_messages m WHERE m.ticket_id = t.id AND m.author = 'team')
         END DESC NULLS LAST
LIMIT 1;
