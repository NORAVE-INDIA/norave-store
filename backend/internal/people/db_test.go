package people

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
)

// Database tests for Notify me joins on the shared Neon dev branch. Off unless NORAVE_DB_TESTS=1.
// The lists are two live products that are in Notify me (read only), plus a test collection made with the role
// Mission Control writes with (PEER_DATABASE_URL) and removed again. People have phones like +919000000001 or
// emails test-...@example.invalid, visits use the day test-e2e-people, and every row is removed again. A list
// that is closed (Pre-order or Ready to ship) cannot be made with that role, so LIST_CLOSED is covered in
// service_test.go with a fake store.

const (
	testDay      = "test-e2e-people-0123456789"
	slugCollOpen = "test-e2e-list-open"
)

type rig struct {
	pool *pgxpool.Pool
	peer *pgx.Conn
	svc  *Service
	a, b string // slugs of two live products in Notify me
}

func (r *rig) wipe() {
	ctx := context.Background()
	// Test people with an order stay (orders are never deleted, so neither is who placed them); deleting them would
	// fail the whole statement and leave this file's own people behind to clash with the next run.
	_, _ = r.pool.Exec(ctx, `DELETE FROM commerce.customers c WHERE (c.phone LIKE '+9190000000%' OR c.email::text ILIKE 'test-%@example.invalid')
		AND NOT EXISTS (SELECT 1 FROM commerce.orders o WHERE o.customer_id = c.id)`)
	_, _ = r.pool.Exec(ctx, `DELETE FROM analytics.visits WHERE day_id = $1`, testDay)
	_, _ = r.peer.Exec(ctx, `DELETE FROM catalog.collection_products WHERE collection_id IN (SELECT id FROM catalog.collections WHERE slug LIKE 'test-e2e-list-%')`)
	_, _ = r.peer.Exec(ctx, `DELETE FROM catalog.collections WHERE slug LIKE 'test-e2e-list-%'`)
}

func newRig(t *testing.T) *rig {
	t.Helper()
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("database tests are off, set NORAVE_DB_TESTS=1")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	ctx := context.Background()
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-people-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	cfg, err := pgx.ParseConfig(os.Getenv("PEER_DATABASE_URL"))
	if err != nil {
		t.Fatal("PEER_DATABASE_URL is not a valid database url")
	}
	cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	peer, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		t.Fatalf("connect as the Mission Control role: %v", err)
	}
	t.Cleanup(func() { _ = peer.Close(context.Background()) })
	r := &rig{pool: pool, peer: peer, svc: &Service{Store: PGStore{Pool: pool}}}
	r.wipe()
	t.Cleanup(r.wipe)

	rows, err := peer.Query(ctx, `SELECT p.id::text, p.slug FROM catalog_public.products_v1 p
		WHERE p.sell_state = 'notify' AND p.slug NOT LIKE 'test-%'
		  AND EXISTS (SELECT 1 FROM catalog_public.variants_v2 v WHERE v.product_id = p.id) ORDER BY p.slug LIMIT 2`)
	if err != nil {
		t.Fatal(err)
	}
	var ids, slugs []string
	for rows.Next() {
		var id, slug string
		if err := rows.Scan(&id, &slug); err != nil {
			t.Fatal(err)
		}
		ids, slugs = append(ids, id), append(slugs, slug)
	}
	rows.Close()
	if len(ids) < 2 {
		t.Skip("need two live products in Notify me")
	}
	r.a, r.b = slugs[0], slugs[1]
	var cid string
	if err := peer.QueryRow(ctx, `INSERT INTO catalog.collections (slug, name, description, status, position, published_at, first_published_at)
		VALUES ($1, 'Test list', '', 'active', 9000, now(), now()) RETURNING id::text`, slugCollOpen).Scan(&cid); err != nil {
		t.Fatalf("make test collection: %v", err)
	}
	for i, id := range ids {
		if _, err := peer.Exec(ctx, `INSERT INTO catalog.collection_products (collection_id, product_id, position) VALUES ($1, $2, $3)`, cid, id, i+1); err != nil {
			t.Fatalf("fill test collection: %v", err)
		}
	}
	return r
}

func (r *rig) visit(t *testing.T) string {
	t.Helper()
	var id string
	err := r.pool.QueryRow(context.Background(), `INSERT INTO analytics.visits (day_id, landing_path, last_path, source, device, consent, pages)
		VALUES ($1, '/', '/', 'direct', 'phone', false, 0) RETURNING id::text`, testDay).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func (r *rig) count(t *testing.T, q string, args ...any) int {
	t.Helper()
	var n int
	if err := r.pool.QueryRow(context.Background(), q, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func product(slug string) ListRef { return ListRef{Kind: KindProduct, Slug: slug} }

func TestDBJoinAndDoubleJoin(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	visit := r.visit(t)

	res, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "90000 00001", Visit: visit, Consent: "day"})
	if err != nil {
		t.Fatal(err)
	}
	if !res.Joined || res.Already || res.Contact != "+91 90••• ••001" || len(res.Token) != 43 {
		t.Fatalf("first join = %+v", res)
	}
	// The same number written another way is the same person and the same join.
	again, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "+91 9000000001"})
	if err != nil || !again.Joined || !again.Already {
		t.Fatalf("double join = %+v, %v", again, err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customers WHERE phone = '+919000000001'`); n != 1 {
		t.Errorf("people with the number = %d, want 1", n)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.list_joins j JOIN commerce.customers c ON c.id = j.customer_id WHERE c.phone = '+919000000001'`); n != 1 {
		t.Errorf("joins = %d, want 1", n)
	}
	var ok bool
	var first *string
	if err := r.pool.QueryRow(ctx, `SELECT contact_ok, first_visit_id::text FROM commerce.customers WHERE phone = '+919000000001'`).Scan(&ok, &first); err != nil {
		t.Fatal(err)
	}
	if !ok || first == nil || *first != visit {
		t.Errorf("contact_ok = %v, first visit = %v, want true and %s", ok, first, visit)
	}
	// The token is kept only as its hash.
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_tokens WHERE token_hash = $1`, HashToken(res.Token)); n != 1 {
		t.Errorf("hashed token rows = %d, want 1", n)
	}
	var exp time.Time
	if err := r.pool.QueryRow(ctx, `SELECT expires_at FROM commerce.customer_tokens WHERE token_hash = $1`, HashToken(res.Token)).Scan(&exp); err != nil {
		t.Fatal(err)
	}
	if exp.After(time.Now().Add(25 * time.Hour)) {
		t.Errorf("an Only today token lasts until %v, want midnight IST", exp)
	}
}

func TestDBOneTapSecondList(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	first, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "test-tap@example.invalid", Consent: "all"})
	if err != nil {
		t.Fatal(err)
	}
	if first.Contact != "t•••@example.invalid" {
		t.Errorf("masked email = %q", first.Contact)
	}
	tap, err := r.svc.Join(ctx, Request{List: product(r.b), Token: first.Token})
	if err != nil || !tap.Joined || tap.Already || tap.Token != "" || tap.Contact != "" {
		t.Fatalf("one tap = %+v, %v", tap, err)
	}
	if n := r.count(t, `SELECT count(DISTINCT customer_id) FROM commerce.list_joins j JOIN commerce.customers c ON c.id = j.customer_id WHERE c.email = 'test-tap@example.invalid'`); n != 1 {
		t.Errorf("people on both lists = %d, want 1", n)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.list_joins j JOIN commerce.customers c ON c.id = j.customer_id WHERE c.email = 'test-tap@example.invalid'`); n != 2 {
		t.Errorf("joins = %d, want 2", n)
	}
	// A year with Allow.
	var exp time.Time
	if err := r.pool.QueryRow(ctx, `SELECT expires_at FROM commerce.customer_tokens WHERE token_hash = $1`, HashToken(first.Token)).Scan(&exp); err != nil {
		t.Fatal(err)
	}
	if exp.Before(time.Now().Add(300 * 24 * time.Hour)) {
		t.Errorf("an Allow token lasts until %v, want about a year", exp)
	}
	// One tap with no token, an unknown token or an expired token asks for details.
	for name, tok := range map[string]string{"none": "", "unknown": strings.Repeat("A", 43)} {
		if _, err := r.svc.Join(ctx, Request{List: product(r.b), Token: tok}); !errors.Is(err, ErrContactNeeded) {
			t.Errorf("%s token: err = %v, want ErrContactNeeded", name, err)
		}
	}
	if _, err := r.pool.Exec(ctx, `UPDATE commerce.customer_tokens SET expires_at = now() - interval '1 minute' WHERE token_hash = $1`, HashToken(first.Token)); err != nil {
		t.Fatal(err)
	}
	if _, err := r.svc.Join(ctx, Request{List: product(r.b), Token: first.Token}); !errors.Is(err, ErrContactNeeded) {
		t.Errorf("expired token: err = %v, want ErrContactNeeded", err)
	}
}

func TestDBNotYouMovesTheDevice(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	a, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000002"})
	if err != nil {
		t.Fatal(err)
	}
	b, err := r.svc.Join(ctx, Request{List: product(r.b), Contact: "9000000003", Token: a.Token})
	if err != nil || b.Already || b.Token == "" || b.Token == a.Token {
		t.Fatalf("other details = %+v, %v", b, err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_tokens WHERE token_hash = $1`, HashToken(a.Token)); n != 0 {
		t.Error("the old token still works after Not you")
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customers WHERE phone IN ('+919000000002', '+919000000003')`); n != 2 {
		t.Errorf("people = %d, want 2", n)
	}
}

func TestDBListNotFoundAndCollection(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	cases := []struct {
		name string
		ref  ListRef
		want error
	}{
		{"missing product", product("test-e2e-nothing"), ErrListNotFound},
		{"missing collection", ListRef{Kind: KindCollection, Slug: "test-e2e-list-none"}, ErrListNotFound},
		{"bad kind", ListRef{Kind: "order", Slug: r.a}, ErrListNotFound},
	}
	for _, c := range cases {
		if _, err := r.svc.Join(ctx, Request{List: c.ref, Contact: "9000000004"}); !errors.Is(err, c.want) {
			t.Errorf("%s: err = %v, want %v", c.name, err, c.want)
		}
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customers WHERE phone = '+919000000004'`); n != 0 {
		t.Errorf("a refused join left %d people behind", n)
	}
	// A collection with nothing to reserve or buy has its own list.
	res, err := r.svc.Join(ctx, Request{List: ListRef{Kind: KindCollection, Slug: slugCollOpen}, Contact: "9000000004"})
	if err != nil || !res.Joined {
		t.Fatalf("collection join = %+v, %v", res, err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.list_joins j JOIN commerce.customers c ON c.id = j.customer_id WHERE c.phone = '+919000000004' AND j.list_kind = 'collection'`); n != 1 {
		t.Errorf("collection joins = %d, want 1", n)
	}
}

func TestDBHoneypotSavesNothing(t *testing.T) {
	r := newRig(t)
	res, err := r.svc.Join(context.Background(), Request{List: product(r.a), Contact: "9000000005", Honeypot: "https://spam.invalid"})
	if err != nil || res.Saved || res.Joined {
		t.Fatalf("honeypot = %+v, %v", res, err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customers WHERE phone = '+919000000005'`); n != 0 {
		t.Errorf("the honeypot saved %d people", n)
	}
}

func TestDBVisitorLinkOnlyWithAllow(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	const visitor = "test-e2e-visitor-0001-abcdef"
	t.Cleanup(func() {
		_, _ = r.pool.Exec(ctx, `DELETE FROM commerce.customer_visitors WHERE visitor_id LIKE 'test-e2e-visitor-%'`)
	})

	first, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000006", Visitor: visitor, Consent: "day"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.svc.Join(ctx, Request{List: product(r.b), Contact: "9000000006", Visitor: visitor}); err != nil {
		t.Fatal(err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_visitors WHERE visitor_id = $1`, visitor); n != 0 {
		t.Errorf("a visitor number was tied to a person without Allow (%d rows)", n)
	}
	if _, err := r.svc.Join(ctx, Request{List: product("test-e2e-nothing"), Contact: "9000000006"}); !errors.Is(err, ErrListNotFound) {
		t.Fatalf("err = %v", err)
	}
	// With Allow, the browser that holds the person's one tap token is tied to them.
	if _, err := r.svc.Join(ctx, Request{List: ListRef{Kind: KindCollection, Slug: slugCollOpen}, Token: first.Token, Visitor: visitor, Consent: "all"}); err != nil {
		t.Fatal(err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_visitors v JOIN commerce.customers c ON c.id = v.customer_id WHERE v.visitor_id = $1 AND c.phone = '+919000000006'`, visitor); n != 1 {
		t.Errorf("visitor links with Allow = %d, want 1", n)
	}
}

func TestDBJoinEventHoldsNoContact(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	visit := r.visit(t)
	if _, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "test-evt@example.invalid", Visit: visit}); err != nil {
		t.Fatal(err)
	}
	// Joining again adds no second event.
	if _, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "test-evt@example.invalid", Visit: visit}); err != nil {
		t.Fatal(err)
	}
	var name, path, props string
	err := r.pool.QueryRow(ctx, `SELECT name, path, props::text FROM analytics.events WHERE visit_id = $1`, visit).Scan(&name, &path, &props)
	if err != nil {
		t.Fatalf("exactly one event expected: %v", err)
	}
	if name != "list_join" || path != "/products/"+r.a || !strings.Contains(props, r.a) {
		t.Errorf("event = %s %s %s", name, path, props)
	}
	if strings.Contains(props, "evt") || strings.Contains(props, "@") || strings.Contains(props, "9000") {
		t.Errorf("the event holds contact details: %s", props)
	}
	// The visit moved to that join's time, and an unknown visit is simply left out.
	res, err := r.svc.Join(ctx, Request{List: product(r.b), Contact: "9000000007", Visit: "00000000-0000-4000-8000-000000000000"})
	if err != nil || !res.Joined {
		t.Fatalf("unknown visit join = %+v, %v", res, err)
	}
}

func TestDBRemovedPersonTakesTheirListsAway(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	res, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000008"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.pool.Exec(ctx, `DELETE FROM commerce.customers WHERE phone = '+919000000008'`); err != nil {
		t.Fatal(err)
	}
	// Their next tap asks for details again.
	if _, err := r.svc.Join(ctx, Request{List: product(r.b), Token: res.Token}); !errors.Is(err, ErrContactNeeded) {
		t.Errorf("err = %v, want ErrContactNeeded", err)
	}
}

// TestDBSignupPageMustExist: a made up page is refused, the home page and a published page are not.
func TestDBSignupPageMustExist(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	if _, err := r.svc.Join(ctx, Request{List: ListRef{KindSignup, "test-no-such-page"}, Contact: "test-signup-fake@example.invalid"}); !errors.Is(err, ErrListNotFound) {
		t.Errorf("made up page = %v", err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customers WHERE email = 'test-signup-fake@example.invalid'`); n != 0 {
		t.Errorf("a refused signup made %d people", n)
	}
	var published string
	if err := r.pool.QueryRow(ctx, `SELECT COALESCE((SELECT p->>'slug' FROM content_public.site_v1 s, jsonb_array_elements(s.payload->'pages'->'list') p WHERE COALESCE(p->>'hidden','false') <> 'true' LIMIT 1), '')`).Scan(&published); err != nil {
		t.Fatal(err)
	}
	if published == "" {
		t.Skip("no published page on the development site")
	}
	if _, err := r.svc.Join(ctx, Request{List: ListRef{KindSignup, published}, Contact: "test-signup-page@example.invalid"}); err != nil {
		t.Errorf("published page %q = %v", published, err)
	}
}

// TestDBSignupKeepsThePage runs a signup through the real role: the person is made with the page, on no list, and a
// second signup with the same details changes nothing.
func TestDBSignupKeepsThePage(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	visit := r.visit(t)
	res, err := r.svc.Join(ctx, Request{List: ListRef{KindSignup, "home"}, Contact: "test-signup@example.invalid", Visit: visit})
	if err != nil || !res.Joined || len(res.Token) != 43 {
		t.Fatalf("signup = %+v, %v", res, err)
	}
	var page *string
	var ok bool
	if err := r.pool.QueryRow(ctx, `SELECT signup_page, contact_ok FROM commerce.customers WHERE email = 'test-signup@example.invalid'`).Scan(&page, &ok); err != nil {
		t.Fatal(err)
	}
	if page == nil || *page != "home" || !ok {
		t.Errorf("signup page = %v, contact_ok = %v", page, ok)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.list_joins j JOIN commerce.customers c ON c.id = j.customer_id WHERE c.email = 'test-signup@example.invalid'`); n != 0 {
		t.Errorf("a signup made %d list joins", n)
	}
	if n := r.count(t, `SELECT count(*) FROM analytics.events WHERE visit_id = $1 AND name = 'signup' AND path = '/' AND props->>'slug' = 'home'`, visit); n != 1 {
		t.Errorf("signup events in the visit = %d, want 1", n)
	}
	if _, err := r.svc.Join(ctx, Request{List: ListRef{KindSignup, "about"}, Contact: "test-signup@example.invalid"}); err != nil {
		t.Fatal(err)
	}
	if err := r.pool.QueryRow(ctx, `SELECT signup_page FROM commerce.customers WHERE email = 'test-signup@example.invalid'`).Scan(&page); err != nil || *page != "home" {
		t.Errorf("second signup changed the page to %v, %v", page, err)
	}
	// Someone who joined a product's list first signs up later with this browser's token: kept, with its time.
	first, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "test-signup-later@example.invalid"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.svc.Join(ctx, Request{List: ListRef{KindSignup, "about"}, Token: first.Token}); err != nil {
		t.Fatal(err)
	}
	var at *time.Time
	if err := r.pool.QueryRow(ctx, `SELECT signup_page, signup_at FROM commerce.customers WHERE email = 'test-signup-later@example.invalid'`).Scan(&page, &at); err != nil {
		t.Fatal(err)
	}
	if page == nil || *page != "about" || at == nil {
		t.Errorf("later signup page = %v, at = %v", page, at)
	}
	// They turn batch emails off, then sign up again with the same token: agreed again, the first page stays.
	if _, err := r.pool.Exec(ctx, `UPDATE commerce.customers SET contact_ok = false WHERE email = 'test-signup-later@example.invalid'`); err != nil {
		t.Fatal(err)
	}
	if _, err := r.svc.Join(ctx, Request{List: ListRef{KindSignup, "home"}, Token: first.Token}); err != nil {
		t.Fatal(err)
	}
	var again bool
	if err := r.pool.QueryRow(ctx, `SELECT contact_ok, signup_page FROM commerce.customers WHERE email = 'test-signup-later@example.invalid'`).Scan(&again, &page); err != nil || !again || *page != "about" {
		t.Errorf("signed up again: contact_ok = %v, page = %v, %v", again, page, err)
	}
}

// Step 15g: a ticked offers box says yes to offers with one record, once; the store's own login cannot set it directly.
func TestDBSignupOffers(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	const who = "test-signup-offers@example.invalid"
	if _, err := r.svc.Join(ctx, Request{List: ListRef{KindSignup, "home"}, Contact: who, Offers: true, OffersWords: "Also send me offers and news"}); err != nil {
		t.Fatal(err)
	}
	var ok bool
	var at *time.Time
	if err := r.pool.QueryRow(ctx, `SELECT offers_ok, offers_ok_at FROM commerce.customers WHERE email = $1`, who).Scan(&ok, &at); err != nil || !ok || at == nil {
		t.Fatalf("offers_ok = %v at %v, %v", ok, at, err)
	}
	records := `SELECT count(*) FROM commerce.consents k JOIN commerce.customers c ON c.id = k.customer_id
		WHERE c.email = $1 AND k.channel = 'offers' AND k.yes AND k.place = 'signup' AND k.words = 'Also send me offers and news'`
	if n := r.count(t, records, who); n != 1 {
		t.Errorf("offers records = %d, want 1", n)
	}
	// The same person ticking again (their own token) is no new choice.
	var token string
	if err := r.pool.QueryRow(ctx, `SELECT id::text FROM commerce.customers WHERE email = $1`, who).Scan(&token); err != nil {
		t.Fatal(err)
	}
	var again bool
	if err := r.pool.QueryRow(ctx, `SELECT commerce.signup_offers($1::uuid, 'Again')`, token).Scan(&again); err != nil || again {
		t.Errorf("second yes = %v, %v", again, err)
	}
	// Someone who never signed up gets nothing from the function, and the store cannot write the column itself.
	if _, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "test-offers-list@example.invalid"}); err != nil {
		t.Fatal(err)
	}
	var listOnly string
	if err := r.pool.QueryRow(ctx, `SELECT id::text FROM commerce.customers WHERE email = 'test-offers-list@example.invalid'`).Scan(&listOnly); err != nil {
		t.Fatal(err)
	}
	if err := r.pool.QueryRow(ctx, `SELECT commerce.signup_offers($1::uuid, 'x')`, listOnly).Scan(&again); err != nil || again {
		t.Errorf("not signed up = %v, %v", again, err)
	}
	if _, err := r.pool.Exec(ctx, `UPDATE commerce.customers SET offers_ok = true WHERE id = $1::uuid`, listOnly); err == nil {
		t.Errorf("the store's login changed offers_ok directly")
	}
}
