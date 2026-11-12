package internalcall

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
)

// Database tests for the signed call endpoint, on the shared Neon dev branch.
// Off unless NORAVE_DB_TESTS=1. Every row is made by this test (key id t1,
// entity ids test-...) and removed again.

const testKeyID = "t1"

type dbRig struct {
	pool     *pgxpool.Pool
	migrator *pgx.Conn
	peer     *pgx.Conn
	keys     Keys
	srv      http.Handler
}

func newDBRig(t *testing.T) *dbRig {
	t.Helper()
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("database tests are off, set NORAVE_DB_TESTS=1")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	ctx := context.Background()
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	simple := func(name string) *pgx.Conn {
		cfg, err := pgx.ParseConfig(os.Getenv(name))
		if err != nil {
			t.Fatalf("%s is not a valid database url", name)
		}
		cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
		c, err := pgx.ConnectConfig(ctx, cfg)
		if err != nil {
			t.Fatalf("connect %s: %v", name, err)
		}
		t.Cleanup(func() { _ = c.Close(context.Background()) })
		return c
	}
	r := &dbRig{pool: pool, migrator: simple("MIGRATION_DATABASE_URL"), peer: simple("PEER_DATABASE_URL")}
	var exists bool
	if err := r.migrator.QueryRow(ctx, `SELECT to_regclass('commerce.internal_nonces') IS NOT NULL`).Scan(&exists); err != nil || !exists {
		t.Fatal("run go run ./cmd/migrate up first, the internal call tables are missing")
	}
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}
	r.keys, err = ParseKeys(testKeyID + ":" + base64.StdEncoding.EncodeToString(key))
	if err != nil {
		t.Fatal(err)
	}
	router := chi.NewRouter()
	router.Route("/internal/v1", func(cr chi.Router) {
		Routes(cr, &Handler{Keys: r.keys, Store: NewPGStore(pool)})
	})
	r.srv = router
	t.Cleanup(func() {
		c := context.Background()
		_, _ = r.migrator.Exec(c, `DELETE FROM commerce.internal_nonces WHERE key_id = 't1'`)
		_, _ = r.migrator.Exec(c, `DELETE FROM commerce.internal_events WHERE entity_id LIKE 'test-%'`)
	})
	return r
}

func randHex(t *testing.T, n int) string {
	t.Helper()
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(b)
}

func randUUID(t *testing.T) string {
	t.Helper()
	h := randHex(t, 16)
	return h[0:8] + "-" + h[8:12] + "-7" + h[13:16] + "-8" + h[17:20] + "-" + h[20:32]
}

func randNonce(t *testing.T) string { return "n" + randHex(t, 10) } // 21 chars

// dbCall is a correctly signed call for a fresh event unless overridden.
type dbCall struct {
	eventID string
	nonce   string
	ts      time.Time
	mutate  func(*http.Request)
}

func (r *dbRig) send(t *testing.T, c dbCall) *httptest.ResponseRecorder {
	t.Helper()
	if c.eventID == "" {
		c.eventID = randUUID(t)
	}
	if c.nonce == "" {
		c.nonce = randNonce(t)
	}
	if c.ts.IsZero() {
		c.ts = time.Now()
	}
	body := fmt.Sprintf(`{"event_id":%q,"event":"product.changed","entity":"product","entity_id":"test-%s","entity_version":3,"tags":["product:test-abc","products"]}`, c.eventID, c.nonce)
	ts := strconv.FormatInt(c.ts.Unix(), 10)
	req := httptest.NewRequest(http.MethodPost, "/internal/v1/events", strings.NewReader(body))
	req.Header = signedHeaders(r.keys, testKeyID, ts, c.nonce, c.eventID, []byte(body))
	req.Header.Set("Content-Type", "application/json")
	if c.mutate != nil {
		c.mutate(req)
	}
	rec := httptest.NewRecorder()
	r.srv.ServeHTTP(rec, req)
	return rec
}

func (r *dbRig) count(t *testing.T, query string, args ...any) int {
	t.Helper()
	var n int
	if err := r.migrator.QueryRow(context.Background(), query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestDBSignedCallAcceptedAndRecorded(t *testing.T) {
	r := newDBRig(t)
	id, nonce := randUUID(t), randNonce(t)
	rec := r.send(t, dbCall{eventID: id, nonce: nonce})
	wantStatus(t, rec, 200, `"received":true,"duplicate":false,"purged":0`)
	var event, entity string
	var tags []string
	var version *int32
	err := r.migrator.QueryRow(context.Background(),
		`SELECT event, entity, entity_version, tags FROM commerce.internal_events WHERE event_id = $1`, id).Scan(&event, &entity, &version, &tags)
	if err != nil || event != "product.changed" || entity != "product" || version == nil || *version != 3 || len(tags) != 2 {
		t.Fatalf("stored row wrong: %v %s %s %v %v", err, event, entity, version, tags)
	}
	// The nonce row lives 15 minutes.
	var mins float64
	if err := r.migrator.QueryRow(context.Background(),
		`SELECT extract(epoch FROM expires_at - now()) / 60 FROM commerce.internal_nonces WHERE nonce = $1`, nonce).Scan(&mins); err != nil {
		t.Fatal(err)
	}
	if mins < 14 || mins > 15.1 {
		t.Fatalf("nonce expires in %.1f minutes, want about 15", mins)
	}
}

func TestDBRefusedCallsWriteNothing(t *testing.T) {
	r := newDBRig(t)
	nonces := func() int {
		return r.count(t, `SELECT count(*) FROM commerce.internal_nonces WHERE key_id = 't1'`)
	}

	// Replay: a second call with a nonce that was already used.
	used := randNonce(t)
	wantStatus(t, r.send(t, dbCall{nonce: used}), 200, `"received":true`)
	before := nonces()
	wantStatus(t, r.send(t, dbCall{nonce: used}), 401, `"INVALID_SIGNATURE"`)

	// A request 301 seconds old.
	wantStatus(t, r.send(t, dbCall{ts: time.Now().Add(-301 * time.Second)}), 401, `"Not allowed."`)

	// A wrong key id and a wrong key.
	wantStatus(t, r.send(t, dbCall{mutate: func(q *http.Request) { q.Header.Set(HeaderKeyID, "zz") }}), 401, `"Not allowed."`)
	wantStatus(t, r.send(t, dbCall{mutate: func(q *http.Request) {
		q.Header.Set(HeaderSignature, Sign(make([]byte, 32), "x"))
	}}), 401, `"Not allowed."`)

	// A body changed by one character after signing.
	wantStatus(t, r.send(t, dbCall{mutate: func(q *http.Request) {
		b := strings.Replace(vectorBody, `"entity_version":1`, `"entity_version":2`, 1)
		q.Body = nopCloser{strings.NewReader(b)}
		q.ContentLength = int64(len(b))
	}}), 401, `"Not allowed."`)

	if after := nonces(); after != before {
		t.Fatalf("refused calls changed the nonce table: %d rows, want %d", after, before)
	}
}

func TestDBDuplicateEventIDAnsweredOnce(t *testing.T) {
	r := newDBRig(t)
	id := randUUID(t)
	wantStatus(t, r.send(t, dbCall{eventID: id}), 200, `"duplicate":false`)
	wantStatus(t, r.send(t, dbCall{eventID: id}), 200, `"received":true,"duplicate":true`)
	if n := r.count(t, `SELECT count(*) FROM commerce.internal_events WHERE event_id = $1`, id); n != 1 {
		t.Fatalf("%d event rows, want 1", n)
	}
}

func TestDBOldRowsAreTidiedByAnAcceptedCall(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	oldNonce, oldEvent := randNonce(t), randUUID(t)
	if _, err := r.migrator.Exec(ctx, `INSERT INTO commerce.internal_nonces (nonce, key_id, expires_at) VALUES ($1, 't1', now() - interval '1 minute')`, oldNonce); err != nil {
		t.Fatal(err)
	}
	if _, err := r.migrator.Exec(ctx, `INSERT INTO commerce.internal_events (event_id, event, entity, entity_id, tags, received_at)
		VALUES ($1, 'site.published', 'site', 'test-old', ARRAY['site'], now() - interval '31 days')`, oldEvent); err != nil {
		t.Fatal(err)
	}
	recent := randUUID(t)
	wantStatus(t, r.send(t, dbCall{eventID: recent}), 200, `"received":true`)
	if n := r.count(t, `SELECT count(*) FROM commerce.internal_nonces WHERE nonce = $1`, oldNonce); n != 0 {
		t.Fatal("the expired nonce was not removed")
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.internal_events WHERE event_id = $1`, oldEvent); n != 0 {
		t.Fatal("the 31 day old event was not removed")
	}
	wantStatus(t, r.send(t, dbCall{}), 200, `"received":true`)
	if n := r.count(t, `SELECT count(*) FROM commerce.internal_events WHERE event_id = $1`, recent); n != 1 {
		t.Fatal("a recent event was removed")
	}
}

func TestDBFiftyParallelCallsAndOneRepeatedNonce(t *testing.T) {
	r := newDBRig(t)
	var wg sync.WaitGroup
	codes := make([]int, 50)
	for i := range codes {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i] = r.send(t, dbCall{}).Code
		}()
	}
	wg.Wait()
	for i, c := range codes {
		if c != 200 {
			t.Fatalf("call %d answered %d", i, c)
		}
	}

	shared := randNonce(t)
	var ok, refused int
	var mu sync.Mutex
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			code := r.send(t, dbCall{nonce: shared}).Code
			mu.Lock()
			defer mu.Unlock()
			switch code {
			case 200:
				ok++
			case 401:
				refused++
			}
		}()
	}
	wg.Wait()
	if ok != 1 || refused != 19 {
		t.Fatalf("one nonce used 20 times at once: %d accepted, %d refused", ok, refused)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.internal_nonces WHERE nonce = $1`, shared); n != 1 {
		t.Fatalf("%d nonce rows", n)
	}
}

func TestDBPrivileges(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	// The peer app role (mc_api) may not read these tables.
	for _, table := range []string{"commerce.internal_nonces", "commerce.internal_events"} {
		if _, err := r.peer.Exec(ctx, "SELECT 1 FROM "+table+" LIMIT 1"); err == nil {
			t.Fatalf("mc_api can read %s", table)
		}
	}
	// store_api may select, insert and delete, never update or truncate.
	conn, err := r.pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	nonce := randNonce(t)
	if _, err := conn.Exec(ctx, `INSERT INTO commerce.internal_nonces (nonce, key_id, expires_at) VALUES ($1, 't1', now())`, nonce); err != nil {
		t.Fatalf("store_api cannot insert: %v", err)
	}
	if _, err := conn.Exec(ctx, `UPDATE commerce.internal_nonces SET key_id = 'zz' WHERE nonce = $1`, nonce); err == nil {
		t.Fatal("store_api can update a nonce")
	}
	if _, err := conn.Exec(ctx, `TRUNCATE commerce.internal_events`); err == nil {
		t.Fatal("store_api can truncate events")
	}
	if _, err := conn.Exec(ctx, `DELETE FROM commerce.internal_nonces WHERE nonce = $1`, nonce); err != nil {
		t.Fatalf("store_api cannot delete: %v", err)
	}
}

// The migration goes down and up again inside a transaction that is rolled
// back, so the shared dev tables are never really dropped.
func TestDBMigrationDownAndUpInsideARolledBackTransaction(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	raw, err := os.ReadFile(filepath.Join("..", "..", "db", "migrations", "00004_internal_calls.sql"))
	if err != nil {
		t.Fatal(err)
	}
	_, afterUp, _ := strings.Cut(string(raw), "-- +goose Up")
	up, down, ok := strings.Cut(afterUp, "-- +goose Down")
	if !ok {
		t.Fatal("migration has no Down section")
	}
	tx, err := r.migrator.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	exists := func() bool {
		var b bool
		if err := tx.QueryRow(ctx, `SELECT to_regclass('commerce.internal_nonces') IS NOT NULL OR to_regclass('commerce.internal_events') IS NOT NULL`).Scan(&b); err != nil {
			t.Fatal(err)
		}
		return b
	}
	if _, err := tx.Exec(ctx, down); err != nil || exists() {
		t.Fatalf("down failed or left tables: %v", err)
	}
	if _, err := tx.Exec(ctx, up); err != nil || !exists() {
		t.Fatalf("up after down failed: %v", err)
	}
}
