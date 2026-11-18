// Package jobs holds the store's periodic work, run by the worker by hand and by the API when Mission Control's
// scheduled tick sends the signed store.hourly notice (the store has no scheduler of its own).
package jobs

import (
	"context"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/bag"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/people"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// Hourly adds up the visit days, removes raw events past 90 days, and clears one tap tokens, bags, ended sessions
// and unused sign in flows past their time. Every part is safe to run twice.
func Hourly(ctx context.Context, q *dbq.Queries, now time.Time) error {
	if err := visits.RollupDays(ctx, q, now); err != nil {
		return err
	}
	if _, err := visits.PruneEvents(ctx, q, now); err != nil {
		return err
	}
	if _, err := people.PruneTokens(ctx, q); err != nil {
		return err
	}
	if _, err := bag.PruneBags(ctx, q); err != nil {
		return err
	}
	_, err := account.ClearEnded(ctx, q)
	return err
}
