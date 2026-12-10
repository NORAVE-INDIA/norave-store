// Package jobs holds the store's periodic work, run by the worker by hand and by the API when Mission Control's
// scheduled tick sends the signed store.hourly notice (the store has no scheduler of its own).
package jobs

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/bag"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/people"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// Hourly adds up the visit days, removes raw events past six months, and clears one tap tokens, bags, ended sessions
// and unused sign in flows past their time, share link codes past theirs, openings past 12 months and search readings past six months. Every step runs even when one before it fails (they do not depend on
// each other), and every step is safe to run twice. The errors come back joined.
func Hourly(ctx context.Context, q *dbq.Queries, now time.Time) error {
	_, events := visits.PruneEvents(ctx, q, now)
	_, tokens := people.PruneTokens(ctx, q)
	_, bags := bag.PruneBags(ctx, q)
	_, signIns := account.ClearEnded(ctx, q)
	_, tries := q.PruneCodeTries(ctx)
	// Share link codes past their time and openings older than 12 months (Phase 17b).
	shares := q.SharePurge(ctx)
	_, readings := q.DeleteOldSearchReadings(ctx, pgtype.Timestamptz{Time: now.AddDate(0, 0, -visits.EventKeepDays), Valid: true})
	return errors.Join(visits.RollupDays(ctx, q, now), events, tokens, bags, signIns, tries, shares, readings)
}
