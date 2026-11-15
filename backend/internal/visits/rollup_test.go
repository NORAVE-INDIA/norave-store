package visits

import (
	"context"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

func TestWindowsAreISTDays(t *testing.T) {
	cases := []struct {
		name, now             string
		wantDays              [2]string
		todayFrom, todayUntil string
	}{
		// 18:29 UTC on the 14th is 23:59 IST on the 14th: still the 14th.
		{"just before IST midnight", "2026-11-14T18:29:59Z", [2]string{"2026-11-13", "2026-11-14"}, "2026-11-13T18:30:00Z", "2026-11-14T18:30:00Z"},
		// 18:30 UTC is IST midnight: the 15th starts.
		{"at IST midnight", "2026-11-14T18:30:00Z", [2]string{"2026-11-14", "2026-11-15"}, "2026-11-14T18:30:00Z", "2026-11-15T18:30:00Z"},
		{"midday UTC", "2026-11-15T07:30:00Z", [2]string{"2026-11-14", "2026-11-15"}, "2026-11-14T18:30:00Z", "2026-11-15T18:30:00Z"},
		{"month change", "2026-11-30T20:00:00Z", [2]string{"2026-11-30", "2026-12-01"}, "2026-11-30T18:30:00Z", "2026-12-01T18:30:00Z"},
	}
	for _, c := range cases {
		now, _ := time.Parse(time.RFC3339, c.now)
		w := Windows(now)
		if len(w) != 2 || w[0].Day != c.wantDays[0] || w[1].Day != c.wantDays[1] {
			t.Errorf("%s: days %+v, want %v", c.name, w, c.wantDays)
			continue
		}
		if got := w[1].From.Format(time.RFC3339); got != c.todayFrom {
			t.Errorf("%s: today starts %s, want %s", c.name, got, c.todayFrom)
		}
		if got := w[1].To.Format(time.RFC3339); got != c.todayUntil {
			t.Errorf("%s: today ends %s, want %s", c.name, got, c.todayUntil)
		}
		if !w[0].To.Equal(w[1].From) {
			t.Errorf("%s: yesterday does not end where today starts", c.name)
		}
	}
}

type fakeTotals struct {
	calls   []string
	deleted []int64
	failOn  string
}

func (f *fakeTotals) rec(name string) error {
	f.calls = append(f.calls, name)
	if name == f.failOn {
		return context.DeadlineExceeded
	}
	return nil
}
func (f *fakeTotals) RollupVisits(context.Context, dbq.RollupVisitsParams) error {
	return f.rec("visits")
}
func (f *fakeTotals) RollupVisitors(context.Context, dbq.RollupVisitorsParams) error {
	return f.rec("visitors")
}
func (f *fakeTotals) RollupEventCount(_ context.Context, a dbq.RollupEventCountParams) error {
	return f.rec(a.Metric)
}
func (f *fakeTotals) RollupEventsBySlug(_ context.Context, a dbq.RollupEventsBySlugParams) error {
	return f.rec(a.Metric)
}
func (f *fakeTotals) RollupVisitsBySource(context.Context, dbq.RollupVisitsBySourceParams) error {
	return f.rec("source")
}
func (f *fakeTotals) RollupVisitsByDevice(context.Context, dbq.RollupVisitsByDeviceParams) error {
	return f.rec("device")
}
func (f *fakeTotals) RollupVisitsByCity(context.Context, dbq.RollupVisitsByCityParams) error {
	return f.rec("city")
}
func (f *fakeTotals) DeleteOldEvents(context.Context, pgtype.Timestamptz) (int64, error) {
	n := f.deleted[0]
	f.deleted = f.deleted[1:]
	return n, nil
}

func TestRollupDaysWritesEveryMetricForBothDays(t *testing.T) {
	f := &fakeTotals{}
	if err := RollupDays(context.Background(), f, clock); err != nil {
		t.Fatal(err)
	}
	metrics := []string{"visits", "visitors", "page_views", "product_views", "collection_views", "searches", "source", "device", "city"}
	if len(f.calls) != 2*len(metrics) {
		t.Fatalf("calls = %v", f.calls)
	}
	for i, m := range f.calls {
		if m != metrics[i%len(metrics)] {
			t.Errorf("call %d = %s, want %s", i, m, metrics[i%len(metrics)])
		}
	}
	f = &fakeTotals{failOn: "visitors"}
	if err := RollupDays(context.Background(), f, clock); err == nil {
		t.Error("want the failure back")
	}
}

func TestPruneEventsRunsInBatches(t *testing.T) {
	f := &fakeTotals{deleted: []int64{5000, 5000, 120}}
	n, err := PruneEvents(context.Background(), f, clock)
	if err != nil || n != 10120 || len(f.deleted) != 0 {
		t.Errorf("removed %d, err %v, left %v", n, err, f.deleted)
	}
}
