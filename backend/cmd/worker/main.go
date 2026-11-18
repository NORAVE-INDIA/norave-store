// Command worker runs one named job once and exits, for Cloud Scheduler and
// for running a job by hand: go run ./cmd/worker <job>
// Jobs are added here as their steps land (for example expire_reservations in S9a).
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/bag"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/config"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/people"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// jobs maps a job name to its function. Every job is safe to run twice.
var jobs = map[string]func(ctx context.Context) error{
	"noop": func(ctx context.Context) error {
		slog.InfoContext(ctx, "Worker is set up, no real jobs yet")
		return nil
	},
	// Run every hour. Each is safe to run twice.
	"rollup_visits": func(ctx context.Context) error {
		return withQueries(ctx, func(q *dbq.Queries) error { return visits.RollupDays(ctx, q, time.Now()) })
	},
	"prune_events": func(ctx context.Context) error {
		return withQueries(ctx, func(q *dbq.Queries) error {
			_, err := visits.PruneEvents(ctx, q, time.Now())
			return err
		})
	},
	// visits_hourly is both of the above plus the old one tap tokens, for one scheduler entry.
	"visits_hourly": func(ctx context.Context) error {
		return withQueries(ctx, func(q *dbq.Queries) error {
			if err := visits.RollupDays(ctx, q, time.Now()); err != nil {
				return err
			}
			if _, err := visits.PruneEvents(ctx, q, time.Now()); err != nil {
				return err
			}
			// One tap tokens, bags, ended sessions and unused sign in flows past their time go in the same run.
			if _, err := people.PruneTokens(ctx, q); err != nil {
				return err
			}
			if _, err := bag.PruneBags(ctx, q); err != nil {
				return err
			}
			_, err := account.ClearEnded(ctx, q)
			return err
		})
	},
}

// withQueries opens the database for one job run.
func withQueries(_ context.Context, fn func(q *dbq.Queries) error) error {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return fmt.Errorf("DATABASE_URL is not set")
	}
	pool, err := db.Open(url, "norave-store-worker")
	if err != nil {
		return err
	}
	defer pool.Close()
	return fn(dbq.New(pool))
}

func main() {
	if err := config.LoadDotEnv(".env"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	logging.Init(logging.OptionsFromEnv("STORE", "36", os.Getenv))
	if len(os.Args) < 2 {
		slog.Error("usage: worker <job>", "jobs", names())
		os.Exit(2)
	}
	name := os.Args[1]
	fn, ok := jobs[name]
	if !ok {
		slog.Error("unknown job", "job_name", name, "jobs", names())
		os.Exit(2)
	}
	var jobErr error
	logging.Job(name, func(ctx context.Context) { jobErr = fn(ctx) })
	if jobErr != nil {
		slog.Error("job failed", "job_name", name, "error", jobErr)
		os.Exit(1)
	}
}

func names() string {
	out := make([]string, 0, len(jobs))
	for k := range jobs {
		out = append(out, k)
	}
	sort.Strings(out)
	return strings.Join(out, ", ")
}
