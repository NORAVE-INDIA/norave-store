package people

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
)

// TestDBSizeWait: a sold out size of a Ready to ship piece takes joins (G3), one with stock does not; the join's event
// names the piece; the account shows the wait with its size until it is answered; asking again starts a new wait.
func TestDBSizeWait(t *testing.T) {
	if os.Getenv("NORAVE_DB_TESTS") != "1" || os.Getenv("PEER_MIGRATION_DATABASE_URL") == "" {
		t.Skip("database tests are off, or PEER_MIGRATION_DATABASE_URL is not set")
	}
	ctx := context.Background()
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-size-wait-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	cat, err := pgx.Connect(ctx, os.Getenv("PEER_MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cat.Close(context.Background()) })
	wipe := func() {
		for _, q := range []string{
			`DELETE FROM catalog.variants WHERE product_id IN (SELECT id FROM catalog.products WHERE slug = 'test-size-wait')`,
			`DELETE FROM catalog.products WHERE slug = 'test-size-wait'`,
		} {
			if _, err := cat.Exec(context.Background(), q); err != nil {
				t.Errorf("clean up: %v", err)
			}
		}
		_, _ = pool.Exec(context.Background(), `DELETE FROM commerce.customers WHERE email::text = 'test-size-wait@example.invalid'`)
		_, _ = pool.Exec(context.Background(), `DELETE FROM analytics.visits WHERE day_id = 'test-size-wait-0123456789'`)
	}
	wipe()
	t.Cleanup(wipe)
	one := func(q interface {
		QueryRow(context.Context, string, ...any) pgx.Row
	}, sql string, args ...any) (out string) {
		t.Helper()
		if err := q.QueryRow(ctx, sql, args...).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	piece := one(cat, `INSERT INTO catalog.products (slug, name, status, sell_state) VALUES ('test-size-wait', 'Test Belt', 'active', 'ready') RETURNING id::text`)
	size := func(name string, stock int) string {
		return one(cat, `INSERT INTO catalog.variants (product_id, sku, size, price_paise, stock_on_hand, status)
			VALUES ($1::uuid, 'TEST-WAIT-' || $2, $2, 149900, $3, 'active') RETURNING id::text`, piece, name, stock)
	}
	gone, there := size("32", 0), size("34", 2)
	visit := one(pool, `INSERT INTO analytics.visits (day_id, landing_path, last_path, source, device, consent, pages)
		VALUES ('test-size-wait-0123456789', '/', '/', 'direct', 'phone', false, 0) RETURNING id::text`)
	svc := &Service{Store: PGStore{Pool: pool}}
	ask := func(id string) (Result, error) {
		return svc.Join(ctx, Request{List: ListRef{Kind: KindSize, Slug: id}, Contact: "test-size-wait@example.invalid", Visit: visit, Words: "Tell me when it is back"})
	}
	if _, err := ask(there); !errors.Is(err, ErrListClosed) {
		t.Fatalf("a size in stock: %v, want closed", err)
	}
	for _, bad := range []string{"test-size-wait", piece} {
		if _, err := ask(bad); !errors.Is(err, ErrListNotFound) {
			t.Fatalf("%s is no size: %v", bad, err)
		}
	}
	if res, err := ask(gone); err != nil || !res.Joined || res.Already {
		t.Fatalf("a sold out size: %+v %v", res, err)
	}
	if res, err := ask(gone); err != nil || !res.Already {
		t.Fatalf("asked twice: %+v %v", res, err)
	}
	if got := one(pool, `SELECT props->>'list' || ' ' || (props->>'slug') || ' ' || path || ' ' || count(*) OVER () FROM analytics.events WHERE visit_id = $1::uuid`, visit); got != "product test-size-wait /products/test-size-wait 1" {
		t.Errorf("event = %q", got)
	}
	who := one(pool, `SELECT id::text FROM commerce.customers WHERE email::text = 'test-size-wait@example.invalid'`)
	lists := func() []account.ListJoin {
		l, err := account.PGStore{Pool: pool}.Lists(ctx, who)
		if err != nil {
			t.Fatal(err)
		}
		return l
	}
	if l := lists(); len(l) != 1 || l[0].Name != "Test Belt, 32" || l[0].Slug != "test-size-wait" {
		t.Fatalf("the account shows %+v", l)
	}
	tell(t, pool, who)
	if l := lists(); len(l) != 0 {
		t.Fatalf("an answered wait still shows: %+v", l)
	}
	if res, err := ask(gone); err != nil || res.Already || len(lists()) != 1 {
		t.Fatalf("asking again after being told: %+v %v", res, err)
	}
}

func tell(t *testing.T, pool *pgxpool.Pool, who string) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `UPDATE commerce.list_joins SET told_at = now() WHERE customer_id = $1::uuid`, who); err != nil {
		t.Fatal(err)
	}
}
