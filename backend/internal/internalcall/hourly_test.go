package internalcall

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

// A signed store.hourly notice runs the hourly clean up once; one that fails still answers 200 (it is done next
// hour, so Mission Control never piles up retries); other notices never run it.
func TestStoreHourlyRunsTheCleanUp(t *testing.T) {
	hourly := `{"event_id":"` + vectorEventID + `","event":"store.hourly","entity":"store","entity_id":"hourly","entity_version":null,"tags":["jobs"]}`
	for _, tc := range []struct {
		name   string
		body   string
		fail   error
		status int
		runs   int
	}{
		{"runs", hourly, nil, 200, 1},
		{"fails, done next hour", hourly, errors.New("database asleep"), 200, 1},
		{"other notices do not run it", vectorBody, nil, 200, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := &rig{store: newMemStore(), keys: vectorKeys(t), now: time.Unix(vectorNow, 0)}
			runs := 0
			h := &Handler{Keys: r.keys, Store: r.store, Now: func() time.Time { return r.now },
				Hourly: func(context.Context) error { runs++; return tc.fail }}
			router := chi.NewRouter()
			router.Route("/internal/v1", func(cr chi.Router) { Routes(cr, h) })
			r.srv = router
			if rec := r.send(call{body: tc.body}); rec.Code != tc.status {
				t.Fatalf("got %d %s, want %d", rec.Code, rec.Body.String(), tc.status)
			}
			if runs != tc.runs {
				t.Fatalf("clean up ran %d times, want %d", runs, tc.runs)
			}
		})
	}
}
