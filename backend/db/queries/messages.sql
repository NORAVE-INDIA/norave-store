-- Campaign emails (Phase 15, 15a): the copy of each email Mission Control sends, the queue of who gets it, and the
-- unsubscribe links. Plan: norave-workspace/08-strategy/tech/PHASE-15-CAMPAIGNS-PLAN.md.

-- name: PutCampaignEmail :execrows
-- Keeps an email as Mission Control sent it. A repeated notice changes nothing; a changed one updates the words
-- and the time only while nothing of it has gone and it was not called back.
INSERT INTO commerce.campaign_emails (id, campaign_id, channel, list_kind, list_id, subject, body, button_label,
                                      button_path, code, send_after, image_key, image_alt)
VALUES (sqlc.arg(id), sqlc.arg(campaign_id), sqlc.arg(channel), sqlc.narg(list_kind), sqlc.narg(list_id),
        sqlc.arg(subject), sqlc.arg(body), sqlc.arg(button_label), sqlc.arg(button_path), sqlc.arg(code),
        sqlc.arg(send_after), sqlc.arg(image_key), sqlc.arg(image_alt))
ON CONFLICT (id) DO UPDATE
SET subject = EXCLUDED.subject, body = EXCLUDED.body, button_label = EXCLUDED.button_label,
    button_path = EXCLUDED.button_path, send_after = EXCLUDED.send_after, image_key = EXCLUDED.image_key,
    image_alt = EXCLUDED.image_alt
WHERE NOT EXISTS (SELECT 1 FROM commerce.message_sends s WHERE s.email_id = EXCLUDED.id AND s.status <> 'queued')
  AND commerce.campaign_emails.called_off_at IS NULL
  AND (commerce.campaign_emails.subject, commerce.campaign_emails.body, commerce.campaign_emails.button_label,
       commerce.campaign_emails.button_path, commerce.campaign_emails.send_after, commerce.campaign_emails.image_key,
       commerce.campaign_emails.image_alt)
      IS DISTINCT FROM (EXCLUDED.subject, EXCLUDED.body, EXCLUDED.button_label, EXCLUDED.button_path, EXCLUDED.send_after,
                        EXCLUDED.image_key, EXCLUDED.image_alt);

-- name: QueueCampaignPeople :execrows
-- Queues the people Mission Control chose for an email, each with the time they said yes to what it is for, so
-- the earliest joiners go first. A birthday note goes before everyone, as tomorrow is too late for it. Only people with an email are queued; the send checks their choice again. A
-- person already queued for the email is left as they are.
INSERT INTO commerce.message_sends (email_id, customer_id, joined_at, not_before)
SELECT e.id, c.id,
       CASE e.channel WHEN 'offers' THEN coalesce(c.offers_ok_at, c.created_at)
                      WHEN 'new_batches' THEN coalesce(c.contact_ok_at, c.signup_at, c.created_at)
                      WHEN 'birthday' THEN to_timestamp(0)
                      ELSE coalesce(j.joined_at, c.created_at) END,
       e.send_after
FROM commerce.campaign_emails e
JOIN commerce.customers c ON c.id = ANY (sqlc.arg(people)::uuid[])
LEFT JOIN commerce.list_joins j ON e.channel = 'list' AND j.customer_id = c.id
                               AND j.list_kind = e.list_kind AND j.list_id = e.list_id
WHERE e.id = sqlc.arg(email_id) AND e.called_off_at IS NULL AND c.email IS NOT NULL
  AND (e.channel <> 'list' OR j.customer_id IS NOT NULL)
ON CONFLICT (email_id, customer_id) DO NOTHING;

-- name: CallOffCampaignEmail :execrows
-- Calls an email back: what has not gone yet never goes.
WITH off AS (
    UPDATE commerce.campaign_emails ce SET called_off_at = coalesce(ce.called_off_at, now()) WHERE ce.id = sqlc.arg(email_id)::uuid RETURNING ce.id
)
UPDATE commerce.message_sends s SET status = 'skipped', reason = 'called_off'
FROM off WHERE s.email_id = off.id AND s.status = 'queued';

-- name: SentSince :one
-- Marketing emails sent since a time (the start of the IST day), for the daily share; an unclear one counts.
SELECT ((SELECT count(*) FROM commerce.message_sends WHERE sent_at >= sqlc.arg(since)::timestamptz)
      + (SELECT count(*) FROM commerce.message_sends WHERE status = 'unknown' AND claimed_at >= sqlc.arg(since)::timestamptz))::int;

-- name: ClaimNextSend :one
-- Takes the next email that is due and marks it sending, so no other run can take it: the earliest due, then the
-- earliest joiner. A row another run holds is passed over. A team run (everyone false) takes only the team's
-- addresses and leaves everyone else's waiting, untouched.
UPDATE commerce.message_sends s SET status = 'sending', claimed_at = now(), unsub_hash = sqlc.arg(unsub_hash)
WHERE s.id = (
    SELECT q.id FROM commerce.message_sends q
    JOIN commerce.customers c ON c.id = q.customer_id
    WHERE q.status = 'queued' AND q.not_before <= now()
      AND (sqlc.arg(everyone)::boolean OR lower(c.email::text) = ANY (sqlc.arg(team)::text[]))
    ORDER BY q.not_before, q.joined_at
    LIMIT 1
    FOR UPDATE OF q SKIP LOCKED
)
RETURNING s.id, s.email_id, s.customer_id;

-- name: SendFacts :one
-- What a claimed email needs: the words, and the person as they are now (their choice, whether they may get email,
-- and whether they already got a marketing email today).
SELECT e.channel, coalesce(e.list_kind, '')::text AS list_kind, e.list_id, e.subject, e.body, e.button_label,
       e.button_path, e.code, e.image_key, e.image_alt, (e.called_off_at IS NOT NULL)::boolean AS called_off,
       coalesce(c.email::text, '')::text AS email, coalesce(c.full_name, '')::text AS full_name,
       (c.anonymised_at IS NOT NULL)::boolean AS anonymised, c.offers_ok, c.reviews_ok,
       (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL)))::boolean AS batches_ok,
       EXISTS (SELECT 1 FROM commerce.list_joins j WHERE j.customer_id = c.id AND j.list_kind = e.list_kind
               AND j.list_id = e.list_id AND (c.contact_ok OR j.told_ok))::boolean AS list_ok,
       (b.birth_day IS NOT NULL)::boolean AS birthday_given,
       -- A birthday on 29 February is kept on the 28th in a year without one. since is midnight IST.
       coalesce(to_char(sqlc.arg(since)::timestamptz AT TIME ZONE 'Asia/Kolkata', 'MMDD') = to_char(make_date(
           extract(year FROM sqlc.arg(since)::timestamptz AT TIME ZONE 'Asia/Kolkata')::int, b.birth_month, 1)
           + least(b.birth_day::int, extract(day FROM make_date(extract(year FROM sqlc.arg(since)::timestamptz AT TIME ZONE 'Asia/Kolkata')::int, b.birth_month, 1)
                   + interval '1 month - 1 day')::int) - 1, 'MMDD'), false)::boolean AS birthday_today,
       EXISTS (SELECT 1 FROM commerce.message_sends o WHERE o.customer_id = c.id AND o.id <> s.id
               AND (o.sent_at >= sqlc.arg(since)::timestamptz
                    OR (o.status = 'unknown' AND o.claimed_at >= sqlc.arg(since)::timestamptz)))::boolean AS sent_today
FROM commerce.message_sends s
JOIN commerce.campaign_emails e ON e.id = s.email_id
JOIN commerce.customers c ON c.id = s.customer_id
LEFT JOIN commerce.customer_profiles b ON b.customer_id = c.id
WHERE s.id = sqlc.arg(send_id);

-- name: FinishSend :exec
-- The outcome of a claimed email: sent, failed or skipped (with why), or back in the queue (status queued) for a
-- later time. Only an email that went, or may have, keeps its unsubscribe token.
UPDATE commerce.message_sends
SET status = sqlc.arg(status)::text, reason = sqlc.arg(reason)::text,
    sent_at = CASE WHEN sqlc.arg(status)::text = 'sent' THEN now() ELSE sent_at END,
    not_before = coalesce(sqlc.narg(not_before)::timestamptz, not_before),
    unsub_hash = CASE WHEN sqlc.arg(status)::text IN ('sent', 'unknown') THEN unsub_hash ELSE NULL END,
    claimed_at = CASE WHEN sqlc.arg(status)::text = 'queued' THEN NULL ELSE claimed_at END
WHERE id = sqlc.arg(id) AND status = 'sending';

-- name: HoldDue :execrows
-- Moves every email due now to a later time (quiet hours, or the daily share used up), keeping their order.
UPDATE commerce.message_sends SET not_before = sqlc.arg(until)::timestamptz
WHERE status = 'queued' AND not_before <= now();

-- name: MoreDue :one
-- Whether an email this run may send is still due now (the same rule as ClaimNextSend).
SELECT EXISTS (
    SELECT 1 FROM commerce.message_sends q JOIN commerce.customers c ON c.id = q.customer_id
    WHERE q.status = 'queued' AND q.not_before <= now()
      AND (sqlc.arg(everyone)::boolean OR lower(c.email::text) = ANY (sqlc.arg(team)::text[]))
)::boolean;

-- name: EndStuckSends :execrows
-- Emails claimed long ago and never finished (the server stopped mid send): marked unknown, never sent again. They
-- may have arrived, so they keep their unsubscribe link.
UPDATE commerce.message_sends SET status = 'unknown', reason = 'stopped_mid_send'
WHERE status = 'sending' AND claimed_at < now() - interval '15 minutes';

-- name: UnsubscribeFacts :one
-- What an unsubscribe link is for, for its page.
SELECT s.id, s.customer_id, e.channel, coalesce(e.list_kind, '')::text AS list_kind, e.list_id,
       (s.unsub_at IS NOT NULL)::boolean AS done
FROM commerce.message_sends s
JOIN commerce.campaign_emails e ON e.id = s.email_id
WHERE s.unsub_hash = sqlc.arg(unsub_hash);
-- name: UnsubscribeEmail :one
-- Uses an unsubscribe link (commerce.unsubscribe_email): the channel, or "" when no email has that link.
SELECT coalesce(commerce.unsubscribe_email(sqlc.arg(unsub_hash)::bytea, sqlc.arg(words)::text), '')::text AS channel;
-- name: RescheduleQueued :exec
-- An email whose time was changed: the people still waiting for it wait for the new time (every rule is checked
-- again when it comes).
UPDATE commerce.message_sends s SET not_before = e.send_after
FROM commerce.campaign_emails e
WHERE e.id = sqlc.arg(email_id) AND s.email_id = e.id AND s.status = 'queued';
