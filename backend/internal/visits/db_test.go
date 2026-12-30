package visits

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Database tests for visits, rollups and pruning, on the shared Neon dev branch. Off unless NORAVE_DB_TESTS=1.
// Every visit is made with a day number that starts test-e2e- and is removed again (its events go with it).
// The rollup and prune tests use days in 2020, long before any real visit, and remove their daily totals.

const testDayPrefix = "test-e2e-"

type visitRig struct {
	pool *pgxpool.Pool
	svc  *Service
	srv  http.Handler
	key  string
}

func newVisitRig(t *testing.T) *visitRig {
	t.Helper()
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("database tests are off, set NORAVE_DB_TESTS=1")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-visits-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	r := &visitRig{pool: pool, key: "test-e2e-team-key"}
	r.svc = &Service{Store: PGStore{Pool: pool}, Secrets: fakeSecrets{val: r.key}, OwnHosts: []string{"norave.in"}}
	router := chi.NewRouter()
	router.Route("/v1", func(cr chi.Router) { Routes(cr, &Handler{Service: r.svc}) })
	r.srv = router
	r.wipe()
	t.Cleanup(r.wipe)
	return r
}

func (r *visitRig) wipe() {
	ctx := context.Background()
	_, _ = r.pool.Exec(ctx, `DELETE FROM analytics.visits WHERE day_id LIKE $1`, testDayPrefix+"%")
	_, _ = r.pool.Exec(ctx, `DELETE FROM analytics.daily_rollups WHERE day IN ('2020-01-09', '2020-01-10')`)
}

func (r *visitRig) count(t *testing.T, query string, args ...any) int {
	t.Helper()
	var n int
	if err := r.pool.QueryRow(context.Background(), query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func testDay(suffix string) string { return testDayPrefix + suffix + "-0123456789" }

// post sends one batch through the real handler and returns the status and the visit number answered.
func (r *visitRig) post(t *testing.T, v VisitInfo, events ...RawEvent) (int, string) {
	t.Helper()
	body, err := json.Marshal(Request{Visit: v, Events: events})
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	r.srv.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/v1/events", strings.NewReader(string(body))))
	var out struct {
		Visit string `json:"visit"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out.Visit
}

func view(path string) RawEvent {
	return RawEvent{Name: "page_view", Path: path, At: time.Now().UTC().Format(time.RFC3339Nano), Props: map[string]any{}}
}

func TestDBFirstBatchMakesAVisitAndASecondJoinsIt(t *testing.T) {
	r := newVisitRig(t)
	ctx := context.Background()
	day := testDay("join")
	v := VisitInfo{Day: day, UserAgent: phoneUA, Consent: true, Visitor: "v_test_e2e_visitor_1", City: "Test City",
		Landing: "/products/x?utm_source=instagram&utm_medium=reel&utm_campaign=test-e2e&secret=1234"}
	code, id := r.post(t, v, view("/products/x"), view("/collections/a"),
		RawEvent{Name: "size_pick", Path: "/products/x", Props: map[string]any{"slug": "x", "size": "M", "typed": "nope"}})
	if code != 200 || id == "" {
		t.Fatalf("first batch: %d %q", code, id)
	}
	var source, medium, campaign, landing, last, device string
	var pages int
	var consent, returning bool
	err := r.pool.QueryRow(ctx,
		`SELECT source, medium, campaign, landing_path, last_path, device, pages, consent, returning_visitor FROM analytics.visits WHERE id = $1`, id).
		Scan(&source, &medium, &campaign, &landing, &last, &device, &pages, &consent, &returning)
	if err != nil {
		t.Fatal(err)
	}
	if source != "instagram" || medium != "reel" || campaign != "test-e2e" || landing != "/products/x" ||
		last != "/collections/a" || device != "phone" || pages != 2 || !consent || returning {
		t.Fatalf("visit wrong: %s %s %s %s %s %s %d %v %v", source, medium, campaign, landing, last, device, pages, consent, returning)
	}
	// The address kept is a path, never the query string.
	if n := r.count(t, `SELECT count(*) FROM analytics.visits WHERE id = $1 AND (landing_path LIKE '%?%' OR last_path LIKE '%?%')`, id); n != 0 {
		t.Fatal("a query string was stored")
	}
	// An unknown prop is dropped, a known one is kept.
	var props map[string]any
	if err := r.pool.QueryRow(ctx, `SELECT props FROM analytics.events WHERE visit_id = $1 AND name = 'size_pick'`, id).Scan(&props); err != nil {
		t.Fatal(err)
	}
	if _, bad := props["typed"]; bad || props["size"] != "M" || props["slug"] != "x" {
		t.Fatalf("event props wrong: %v", props)
	}

	// A second batch with the same visit joins it: pages rise, last_path moves, no second visit.
	code, id2 := r.post(t, VisitInfo{ID: id, Day: day, UserAgent: phoneUA, Consent: true, Visitor: v.Visitor, Landing: v.Landing}, view("/search"))
	if code != 200 || id2 != id {
		t.Fatalf("second batch: %d %q, want the same visit %q", code, id2, id)
	}
	if err := r.pool.QueryRow(ctx, `SELECT pages, last_path FROM analytics.visits WHERE id = $1`, id).Scan(&pages, &last); err != nil {
		t.Fatal(err)
	}
	if pages != 3 || last != "/search" {
		t.Fatalf("after joining: pages %d last %s, want 3 and /search", pages, last)
	}
	if n := r.count(t, `SELECT count(*) FROM analytics.visits WHERE day_id = $1`, day); n != 1 {
		t.Fatalf("%d visits for the day, want 1", n)
	}
	if n := r.count(t, `SELECT count(*) FROM analytics.events WHERE visit_id = $1`, id); n != 4 {
		t.Fatalf("%d events, want 4", n)
	}

	// Another day number never joins: a new visit is made, and it is a returning visitor.
	code, id3 := r.post(t, VisitInfo{ID: id, Day: testDay("other"), UserAgent: phoneUA, Consent: true, Visitor: v.Visitor, Landing: "/"}, view("/"))
	if code != 200 || id3 == id {
		t.Fatalf("other day: %d %q, want a new visit", code, id3)
	}
	var ret bool
	if err := r.pool.QueryRow(ctx, `SELECT returning_visitor FROM analytics.visits WHERE id = $1`, id3).Scan(&ret); err != nil || !ret {
		t.Fatalf("a second visit of a known visitor must be returning: %v %v", ret, err)
	}
}

func TestDBOnlyTodayKeepsNoVisitorID(t *testing.T) {
	r := newVisitRig(t)
	code, id := r.post(t, VisitInfo{Day: testDay("day"), UserAgent: laptopUA, Consent: false, Visitor: "v_should_not_be_kept_123", Landing: "/"}, view("/"))
	if code != 200 || id == "" {
		t.Fatalf("got %d %q", code, id)
	}
	var visitorSet, consent bool
	var device string
	if err := r.pool.QueryRow(context.Background(), `SELECT visitor_id IS NOT NULL, consent, device FROM analytics.visits WHERE id = $1`, id).Scan(&visitorSet, &consent, &device); err != nil {
		t.Fatal(err)
	}
	if visitorSet || consent || device != "computer" {
		t.Fatalf("only today: visitor kept %v consent %v device %s", visitorSet, consent, device)
	}
}

func TestDBBotAndTeamDeviceWriteNothing(t *testing.T) {
	r := newVisitRig(t)
	before := r.count(t, `SELECT count(*) FROM analytics.visits`)
	beforeEvents := r.count(t, `SELECT count(*) FROM analytics.events`)

	code, id := r.post(t, VisitInfo{Day: testDay("bot"), UserAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)", Landing: "/"}, view("/"))
	if code != 202 || id != "" {
		t.Fatalf("bot: %d %q, want 202 and no visit", code, id)
	}
	team := "Akash." + TeamSig(r.key, "Akash")
	code, id = r.post(t, VisitInfo{Day: testDay("team"), UserAgent: phoneUA, Team: team, Landing: "/"}, view("/"))
	if code != 202 || id != "" {
		t.Fatalf("team device: %d %q, want 202 and no visit", code, id)
	}
	// A team value signed with the wrong key is an ordinary shopper.
	code, id = r.post(t, VisitInfo{Day: testDay("fake"), UserAgent: phoneUA, Team: "Akash." + TeamSig("wrong-key", "Akash"), Landing: "/"}, view("/"))
	if code != 200 || id == "" {
		t.Fatalf("forged team cookie: %d %q, want it counted", code, id)
	}
	if n := r.count(t, `SELECT count(*) FROM analytics.visits WHERE day_id IN ($1, $2)`, testDay("bot"), testDay("team")); n != 0 {
		t.Fatalf("%d visits written for a bot or a team device", n)
	}
	// Only the forged one was written (one visit, one event). Real shoppers may add rows meanwhile, so check ours.
	if n := r.count(t, `SELECT count(*) FROM analytics.visits WHERE day_id = $1`, testDay("fake")); n != 1 {
		t.Fatalf("%d forged visits, want 1", n)
	}
	if got := r.count(t, `SELECT count(*) FROM analytics.visits`) - before; got < 1 {
		t.Fatalf("%d new visits, want at least 1", got)
	}
	_ = beforeEvents
}

func TestDBBadBodiesAreRefused(t *testing.T) {
	r := newVisitRig(t)
	for name, tc := range map[string]struct {
		body string
		want int
		code string
	}{
		"empty":     {"", 400, "BODY_REQUIRED"},
		"not json":  {"{nope", 400, "BAD_JSON"},
		"bad day":   {`{"visit":{"day":"short"},"events":[]}`, 400, "VALIDATION"},
		"too large": {`{"visit":{"day":"` + testDay("big") + `","landing":"` + strings.Repeat("a", MaxBodyBytes) + `"},"events":[]}`, 413, "BODY_TOO_LARGE"},
	} {
		rec := httptest.NewRecorder()
		r.srv.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/v1/events", strings.NewReader(tc.body)))
		if rec.Code != tc.want || !strings.Contains(rec.Body.String(), tc.code) {
			t.Errorf("%s: %d %s, want %d %s", name, rec.Code, rec.Body.String(), tc.want, tc.code)
		}
	}
	events := make([]RawEvent, MaxEvents+1)
	for i := range events {
		events[i] = view("/")
	}
	body, _ := json.Marshal(Request{Visit: VisitInfo{Day: testDay("many"), UserAgent: phoneUA}, Events: events})
	rec := httptest.NewRecorder()
	r.srv.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/v1/events", strings.NewReader(string(body))))
	if rec.Code != 400 || !strings.Contains(rec.Body.String(), "TOO_MANY_EVENTS") {
		t.Errorf("too many: %d %s", rec.Code, rec.Body.String())
	}
	if n := r.count(t, `SELECT count(*) FROM analytics.visits WHERE day_id IN ($1, $2)`, testDay("big"), testDay("many")); n != 0 {
		t.Errorf("a refused batch wrote %d visits", n)
	}
}

func TestDBRollupAndPruneGiveRightTotalsAndOnlyPruneOldRows(t *testing.T) {
	r := newVisitRig(t)
	ctx := context.Background()
	q := dbq.New(r.pool)
	// 2020-01-10 10:00 IST is 04:30 UTC.
	started := time.Date(2020, 1, 10, 4, 30, 0, 0, time.UTC)
	insertVisit := func(day, source, device, city string, withVisitor bool) string {
		t.Helper()
		var visitor *string
		if withVisitor {
			s := "v_" + day
			visitor = &s
		}
		var id string
		err := r.pool.QueryRow(ctx, `INSERT INTO analytics.visits (visitor_id, day_id, started_at, last_at, landing_path, last_path, source, device, city, consent, pages)
			VALUES ($1, $2, $3, $3, '/', '/', $4, $5, NULLIF($6, ''), $7, 1) RETURNING id::text`,
			visitor, day, started, source, device, city, withVisitor).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	insertEvent := func(visit, name, props string, at time.Time) {
		t.Helper()
		if _, err := r.pool.Exec(ctx, `INSERT INTO analytics.events (visit_id, name, path, props, occurred_at) VALUES ($1, $2, '/', $3::jsonb, $4)`, visit, name, props, at); err != nil {
			t.Fatal(err)
		}
	}
	a := insertVisit(testDay("ra")+"-a", "instagram", "phone", "Test City", true)
	b := insertVisit(testDay("rb")+"-b", "direct", "computer", "", false)
	c := insertVisit(testDay("rc")+"-c", "instagram", "phone", "Test City", false)
	insertEvent(a, "page_view", `{}`, started)
	insertEvent(a, "page_view", `{}`, started.Add(time.Minute))
	insertEvent(a, "product_view", `{"slug":"test-e2e-hat"}`, started)
	insertEvent(b, "page_view", `{}`, started)
	insertEvent(b, "product_view", `{"slug":"test-e2e-hat"}`, started)
	insertEvent(b, "search", `{"q":"hat"}`, started)
	insertEvent(c, "collection_view", `{"slug":"test-e2e-col"}`, started)
	// A young event (after the prune cutoff) on the same visit.
	insertEvent(a, "page_view", `{}`, time.Date(2020, 5, 20, 0, 0, 0, 0, time.UTC))

	now := time.Date(2020, 1, 10, 6, 0, 0, 0, time.UTC)
	for i := 0; i < 2; i++ { // twice: safe to repeat
		if err := RollupDays(ctx, q, now); err != nil {
			t.Fatal(err)
		}
	}
	total := func(metric, dim string) int {
		t.Helper()
		var v int64
		err := r.pool.QueryRow(ctx, `SELECT value FROM analytics.daily_rollups WHERE day = '2020-01-10' AND metric = $1 AND dimension = $2`, metric, dim).Scan(&v)
		if err != nil {
			return -1
		}
		return int(v)
	}
	want := map[string]int{
		"visits|": 3, "visitors|": 3, "page_views|": 3, "product_views|test-e2e-hat": 2, "collection_views|test-e2e-col": 1,
		"searches|": 1, "source|instagram": 2, "source|direct": 1, "device|phone": 2, "device|computer": 1, "city|Test City": 2,
	}
	for k, w := range want {
		m, d, _ := strings.Cut(k, "|")
		if got := total(m, d); got != w {
			t.Errorf("rollup %s: got %d, want %d", k, got, w)
		}
	}

	// Prune with a clock ten days past the keep period: only the January events go; the May one, the visits and the
	// totals stay. Tied to EventKeepDays, so a longer keep never leaves this test pruning nothing.
	removed, err := PruneEvents(ctx, q, now.AddDate(0, 0, EventKeepDays+10))
	if err != nil {
		t.Fatal(err)
	}
	if removed != 7 {
		t.Errorf("pruned %d events, want 7", removed)
	}
	if n := r.count(t, `SELECT count(*) FROM analytics.events WHERE visit_id = $1`, a); n != 1 {
		t.Errorf("%d events left on the visit, want the 1 young one", n)
	}
	if n := r.count(t, `SELECT count(*) FROM analytics.visits WHERE day_id LIKE $1`, testDayPrefix+"r%"); n != 3 {
		t.Errorf("%d visits left, want 3", n)
	}
	if got := total("visits", ""); got != 3 {
		t.Errorf("daily total after prune: %d, want 3", got)
	}
}

func TestDBASideIsKeptAndTheOtherOneMakesItBoth(t *testing.T) {
	r := newVisitRig(t)
	day := testDay("side")
	side := func(s string) RawEvent { return RawEvent{Name: "side", Path: "/", Props: map[string]any{"side": s}} }
	v := VisitInfo{Day: day, UserAgent: phoneUA, Landing: "/products/x"}
	// Each batch joins the visit: a page of neither side, his, neither again, his again, then hers, then his.
	for i, step := range []struct {
		events []RawEvent
		want   string
	}{
		{[]RawEvent{view("/products/x")}, ""},
		{[]RawEvent{view("/"), side("men")}, "men"},
		{[]RawEvent{view("/bag")}, "men"},
		{[]RawEvent{view("/shop"), side("men")}, "men"},
		{[]RawEvent{view("/women"), side("women")}, "both"},
		{[]RawEvent{view("/"), side("men")}, "both"},
	} {
		code, id := r.post(t, v, step.events...)
		if code != 200 || id == "" {
			t.Fatalf("batch %d: %d", i, code)
		}
		v.ID = id
		var got string
		if err := r.pool.QueryRow(context.Background(), `SELECT COALESCE(side, '') FROM analytics.visits WHERE id = $1`, id).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != step.want {
			t.Fatalf("after batch %d the side is %q, want %q", i, got, step.want)
		}
	}
	if n := r.count(t, `SELECT count(*) FROM analytics.events WHERE visit_id = $1 AND name = 'side'`, v.ID); n != 0 {
		t.Fatalf("%d side rows kept, want none", n)
	}
}
