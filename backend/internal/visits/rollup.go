package visits

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// EventKeepDays is how long raw events are kept, six months (owner, 2026-12-02), and Mission Control's Demand and
// Funnel ranges reach back as far. Visits and the daily totals stay.
const EventKeepDays = 186

// ist is the store's day. India has no daylight saving, so a fixed offset is exact and needs no time zone files.
var ist = time.FixedZone("IST", 5*3600+30*60)

// Window is one IST day as the span of time it covers.
type Window struct {
	Day      string // 2006-01-02
	From, To time.Time
}

// Windows returns yesterday and today in IST, the two days the hourly job recomputes.
func Windows(now time.Time) []Window {
	local := now.In(ist)
	midnight := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, ist)
	out := make([]Window, 0, 2)
	for _, start := range []time.Time{midnight.AddDate(0, 0, -1), midnight} {
		out = append(out, Window{Day: start.Format("2006-01-02"), From: start.UTC(), To: start.AddDate(0, 0, 1).UTC()})
	}
	return out
}

// Totals is what the hourly job needs from the database. *dbq.Queries satisfies it.
type Totals interface {
	RollupVisits(ctx context.Context, arg dbq.RollupVisitsParams) error
	RollupVisitors(ctx context.Context, arg dbq.RollupVisitorsParams) error
	RollupEventCount(ctx context.Context, arg dbq.RollupEventCountParams) error
	RollupEventsBySlug(ctx context.Context, arg dbq.RollupEventsBySlugParams) error
	RollupVisitsBySource(ctx context.Context, arg dbq.RollupVisitsBySourceParams) error
	RollupVisitsByDevice(ctx context.Context, arg dbq.RollupVisitsByDeviceParams) error
	RollupVisitsByCity(ctx context.Context, arg dbq.RollupVisitsByCityParams) error
	DeleteOldEvents(ctx context.Context, before pgtype.Timestamptz) (int64, error)
}

// RollupDays rewrites the daily totals for yesterday and today. Safe to run any number of times.
func RollupDays(ctx context.Context, q Totals, now time.Time) error {
	for _, w := range Windows(now) {
		day := pgtype.Date{}
		if err := day.Scan(w.Day); err != nil {
			return fmt.Errorf("day %s: %w", w.Day, err)
		}
		from, to := ts(w.From), ts(w.To)
		steps := []func() error{
			func() error { return q.RollupVisits(ctx, dbq.RollupVisitsParams{Day: day, FromAt: from, ToAt: to}) },
			func() error { return q.RollupVisitors(ctx, dbq.RollupVisitorsParams{Day: day, FromAt: from, ToAt: to}) },
			func() error {
				return q.RollupEventCount(ctx, dbq.RollupEventCountParams{Day: day, Metric: "page_views", EventName: "page_view", FromAt: from, ToAt: to})
			},
			func() error {
				return q.RollupEventsBySlug(ctx, dbq.RollupEventsBySlugParams{Day: day, Metric: "product_views", EventName: "product_view", FromAt: from, ToAt: to})
			},
			func() error {
				return q.RollupEventsBySlug(ctx, dbq.RollupEventsBySlugParams{Day: day, Metric: "collection_views", EventName: "collection_view", FromAt: from, ToAt: to})
			},
			func() error {
				return q.RollupEventCount(ctx, dbq.RollupEventCountParams{Day: day, Metric: "searches", EventName: "search", FromAt: from, ToAt: to})
			},
			func() error {
				return q.RollupVisitsBySource(ctx, dbq.RollupVisitsBySourceParams{Day: day, FromAt: from, ToAt: to})
			},
			func() error {
				return q.RollupVisitsByDevice(ctx, dbq.RollupVisitsByDeviceParams{Day: day, FromAt: from, ToAt: to})
			},
			func() error {
				return q.RollupVisitsByCity(ctx, dbq.RollupVisitsByCityParams{Day: day, FromAt: from, ToAt: to})
			},
		}
		for _, step := range steps {
			if err := step(); err != nil {
				return fmt.Errorf("rollup %s: %w", w.Day, err)
			}
		}
	}
	slog.InfoContext(ctx, "Daily visit totals updated for yesterday and today", "days", len(Windows(now)))
	return nil
}

// PruneEvents deletes raw events older than EventKeepDays, in batches, and returns how many went.
func PruneEvents(ctx context.Context, q Totals, now time.Time) (int64, error) {
	before := ts(now.AddDate(0, 0, -EventKeepDays))
	var total int64
	for {
		n, err := q.DeleteOldEvents(ctx, before)
		if err != nil {
			return total, fmt.Errorf("delete old events: %w", err)
		}
		total += n
		if n < 5000 {
			break
		}
	}
	slog.InfoContext(ctx, "Old visit events cleared", "removed", total, "kept_days", EventKeepDays)
	return total, nil
}
