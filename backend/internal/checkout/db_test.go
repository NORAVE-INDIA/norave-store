package checkout

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
)

// Database tests for checkout (S9a-1) on the shared Neon dev branch, off unless NORAVE_DB_TESTS=1. They run the real
// paid step with the simulator: DATABASE_URL is the store's login, the store's MIGRATION_DATABASE_URL moves an
// order's clock, and Mission Control's migrator (read from its own .env) makes test- products with stock and a batch.
// Orders are never deleted: the shopper is anonymised at the end, the catalog rows are removed.

type dbRig struct {
	pool    *pgxpool.Pool
	storeMg *pgx.Conn
	catalog *pgx.Conn
	tag     string
	prods   []string
}

func hexRand(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func newDBRig(t *testing.T) *dbRig {
	t.Helper()
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("set NORAVE_DB_TESTS=1 to run database tests")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	mcEnv, err := godotenv.Read(filepath.Join("..", "..", "..", "..", "norave-mission-control", "backend", ".env"))
	if err != nil || mcEnv["MIGRATION_DATABASE_URL"] == "" {
		t.Skip("Mission Control's .env is needed to make test products")
	}
	ctx := context.Background()
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-checkout-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	storeMg, err := pgx.Connect(ctx, os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = storeMg.Close(context.Background()) })
	// Mission Control's login, on the database this run uses: its .env may point at another one.
	catCfg, err := pgx.ParseConfig(os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	mcCfg, err := pgx.ParseConfig(mcEnv["MIGRATION_DATABASE_URL"])
	if err != nil {
		t.Fatal(err)
	}
	catCfg.User, catCfg.Password = mcCfg.User, mcCfg.Password
	cat, err := pgx.ConnectConfig(ctx, catCfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cat.Close(context.Background()) })
	// A run stopped before its clean up leaves its products live on the store (nine were found on 20 Nov 2026), so
	// any older than an hour go first. A run still going is younger than that.
	var stale []string
	if err := cat.QueryRow(ctx, `SELECT coalesce(array_agg(id::text), '{}') FROM catalog.products
		WHERE slug LIKE 'test-chk-%' AND created_at < now() - interval '1 hour'`).Scan(&stale); err != nil {
		t.Fatal(err)
	}
	(&dbRig{pool: pool, catalog: cat, storeMg: storeMg, prods: stale}).cleanup(t)
	r := &dbRig{pool: pool, storeMg: storeMg, catalog: cat, tag: "test-chk-" + hexRand(4)}
	t.Cleanup(func() { r.cleanup(t) })
	return r
}

// cleanup removes the test products; a failure is reported, so no test product is ever left on the store.
func (r *dbRig) cleanup(t *testing.T) {
	ctx := context.Background()
	// Orders are never deleted, so a test order still waiting for payment is cancelled first; this hands its
	// hold back properly instead of leaving it pointing at a deleted hold the unpaid sweep can never let go.
	if r.storeMg != nil {
		var variants []string
		if err := r.catalog.QueryRow(ctx, `SELECT coalesce(array_agg(id::text), '{}') FROM catalog.variants WHERE product_id = ANY($1::uuid[])`, r.prods).Scan(&variants); err != nil {
			t.Errorf("find test variants: %v", err)
		}
		// Through the store's own role: only it may call the order functions.
		if _, err := r.pool.Exec(ctx, `SELECT commerce.transition_order(o.id, 'cancelled', 'store', 'Test clean up')
			FROM commerce.orders o WHERE o.status = 'pending_payment'
			  AND EXISTS (SELECT 1 FROM commerce.order_lines l WHERE l.order_id = o.id AND l.variant_id = ANY($1::uuid[]))`, variants); err != nil {
			t.Errorf("cancel test orders: %v", err)
		}
		// Reviews (Phase 8) are the only thing written on an order that goes with the test: never left waiting for the team.
		if _, err := r.storeMg.Exec(ctx, `DELETE FROM commerce.reviews WHERE product_id = ANY($1::uuid[])`, r.prods); err != nil {
			t.Errorf("remove test reviews: %v", err)
		}
	}
	for _, q := range []string{
		// Movements point at reservations, so they go first.
		`DELETE FROM catalog.stock_movements WHERE variant_id IN (SELECT id FROM catalog.variants WHERE product_id = ANY($1::uuid[]))`,
		`DELETE FROM catalog.stock_reservations WHERE variant_id IN (SELECT id FROM catalog.variants WHERE product_id = ANY($1::uuid[]))`,
		`DELETE FROM catalog.batch_pieces WHERE batch_id IN (SELECT id FROM catalog.batches WHERE product_id = ANY($1::uuid[]))`,
		`DELETE FROM catalog.batches WHERE product_id = ANY($1::uuid[])`,
		`DELETE FROM catalog.variants WHERE product_id = ANY($1::uuid[])`,
		`DELETE FROM catalog.products WHERE id = ANY($1::uuid[])`,
	} {
		if _, err := r.catalog.Exec(ctx, q, r.prods); err != nil {
			t.Errorf("clean up test products: %v", err)
		}
	}
}

func (r *dbRig) q(t *testing.T, c *pgx.Conn, sql string, args ...any) string {
	t.Helper()
	var out string
	if err := c.QueryRow(context.Background(), sql, args...).Scan(&out); err != nil {
		t.Fatalf("%s: %v", strings.Fields(sql)[0], err)
	}
	return out
}

// product makes a test product with one size. Ready to ship has stock; Pre-order has an open batch of pieces.
func (r *dbRig) product(t *testing.T, state string, stock, pieces int) (variant, batch string) {
	t.Helper()
	p := r.q(t, r.catalog, `INSERT INTO catalog.products (slug, name, status, sell_state) VALUES ($1, $2, 'active', $3) RETURNING id::text`,
		r.tag+"-"+hexRand(3), "Test "+state+" "+hexRand(2), state)
	r.prods = append(r.prods, p)
	variant = r.q(t, r.catalog, `INSERT INTO catalog.variants (product_id, sku, size, price_paise, stock_on_hand, status)
		VALUES ($1::uuid, $2, 'M', 149900, $3, 'active') RETURNING id::text`, p, "TEST-"+strings.ToUpper(hexRand(4)), stock)
	if pieces > 0 {
		batch = r.q(t, r.catalog, `INSERT INTO catalog.batches (product_id, number, pieces, go_ahead, opens_at, closes_at, dispatch_by, state)
			VALUES ($1::uuid, 1, $2, 1, now() - interval '1 hour', now() + interval '1 day', current_date + 30, 'open') RETURNING id::text`, p, pieces)
	}
	return variant, batch
}

func sha256Of(s string) []byte {
	h := sha256.Sum256([]byte(s))
	return h[:]
}

// shopper signs a test person in, saves an address and fills their bag. It returns the session token and address.
func (r *dbRig) shopper(t *testing.T, name string, lines map[string]int) (token, address string) {
	t.Helper()
	ctx := context.Background()
	token = hexRand(32)
	h := sha256Of(token)
	email := r.tag + "-" + name + "@account.invalid"
	var customer string
	if err := r.pool.QueryRow(ctx, `SELECT customer_id::text FROM commerce.sign_in_google($1, $2, 'Test Shopper', NULL, $3, NULL, 'Mac, Chrome', NULL)`,
		r.tag+name, email, h).Scan(&customer); err != nil {
		t.Fatalf("sign in: %v", err)
	}
	t.Cleanup(func() {
		// Orders are kept for tax records, so the person is anonymised, not deleted.
		_, _ = r.pool.Exec(context.Background(), `SELECT commerce.delete_shopper($1, $2)`, h, email)
	})
	if err := r.pool.QueryRow(ctx, `SELECT commerce.address_save($1, NULL, 'Test Shopper', '+919876543210', '1 Test Road', NULL, NULL,
		'Test City', '07', '110001', NULL, NULL, true)::text`, h).Scan(&address); err != nil {
		t.Fatalf("save address: %v", err)
	}
	var bag string
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.bags (key_hash, customer_id, expires_at) VALUES ($1, $2::uuid, now() + interval '1 day') RETURNING id::text`,
		sha256Of(hexRand(16)), customer).Scan(&bag); err != nil {
		t.Fatalf("bag: %v", err)
	}
	for v, q := range lines {
		if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.bag_lines (bag_id, variant_id, quantity, price_paise_added) VALUES ($1::uuid, $2::uuid, $3, 149900)`, bag, v, q); err != nil {
			t.Fatalf("bag line: %v", err)
		}
	}
	return token, address
}

func (r *dbRig) service() *Service {
	return &Service{Store: PGStore{Pool: r.pool}, HashToken: sha256Of, AllowSimulator: true}
}

func (r *dbRig) num(t *testing.T, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := r.pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatalf("%v", err)
	}
	return n
}

func (r *dbRig) catalogNum(t *testing.T, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := r.catalog.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatalf("%v", err)
	}
	return n
}

func TestDBCheckoutWithTheSimulator(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 3, 0)
	pre, batch := r.product(t, "preorder", 0, 2)
	tok, addr := r.shopper(t, "a", map[string]int{ready: 2, pre: 1})
	s := r.service()
	// The Funnel's checkout steps (S9a-4c) land on the shopper's visit; the visit goes when the test ends.
	var visit string
	if err := r.pool.QueryRow(ctx, `INSERT INTO analytics.visits (day_id, landing_path, last_path, source, device, consent, pages)
		VALUES ('test-checkout-steps-' || $1, '/', '/', 'direct', 'phone', false, 0) RETURNING id::text`, hexRand(8)).Scan(&visit); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = r.pool.Exec(context.Background(), `DELETE FROM analytics.visits WHERE id = $1::uuid`, visit)
	})

	sum, err := s.Start(ctx, tok, visit, "")
	if err != nil || sum.Plan.TotalPaise != 3*149900 || len(sum.Addresses) != 1 || !sum.Test {
		t.Fatalf("start %+v %v", sum, err)
	}
	// The window comes from Mission Control's delivery settings (S9c), and the order line keeps its leave-by day.
	win, err := PGStore{Pool: r.pool}.DeliveryWindow(ctx)
	if err != nil || win.Min < 1 || win.Max < win.Min || win.CourierMin < 1 || win.CourierMax < win.CourierMin {
		t.Fatalf("delivery window %+v %v", win, err)
	}
	for _, l := range sum.Plan.Lines {
		if !l.Preorder && l.Promise != win.Promise() {
			t.Fatalf("ready line promise %q, want %q", l.Promise, win.Promise())
		}
	}
	key := "test-key-" + hexRand(8)
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: key, Total: sum.Plan.TotalPaise, Visit: visit})
	if err != nil || !w.Test || w.Engine != "simulator" {
		t.Fatalf("pay %+v %v", w, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM analytics.events WHERE visit_id = $1::uuid AND path = '/checkout'
	    AND ((name = 'checkout_open' AND props = '{}'::jsonb) OR (name = 'pay_start' AND props->>'order' = $2))`, visit, w.OrderNumber); n != 2 {
		t.Fatalf("checkout_open and pay_start with the order's number on the visit, found %d", n)
	}
	again, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: key, Total: sum.Plan.TotalPaise})
	if err != nil || again.OrderNumber != w.OrderNumber || again.ProviderOrderID != w.ProviderOrderID {
		t.Fatalf("a double tap makes one order: %+v %v", again, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders WHERE idempotency_key = $1`, key); n != 1 {
		t.Fatalf("orders for one key = %d", n)
	}
	if n := r.num(t, `SELECT available FROM catalog_public.variants_v2 WHERE id = $1::uuid`, ready); n != 1 {
		t.Fatalf("2 of 3 are held while paying, left %d", n)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders WHERE number = $1 AND is_test AND ship_city = 'Test City' AND ship_state_code = '07' AND pay_engine = 'simulator'`, w.OrderNumber); n != 1 {
		t.Fatal("the order keeps a copy of the address and is a test order")
	}

	if _, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "failed"}); err == nil {
		t.Fatal("a declined test payment is not paid")
	}
	retry, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: key, Total: sum.Plan.TotalPaise})
	if err != nil || retry.ProviderOrderID == w.ProviderOrderID {
		t.Fatalf("after a failed try Pay opens a new payment: %+v %v", retry, err)
	}
	d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: retry.ProviderOrderID, Outcome: "paid"})
	if err != nil || !d.Paid {
		t.Fatalf("paid %+v %v", d, err)
	}
	if d2, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: retry.ProviderOrderID, Outcome: "paid"}); err != nil || !d2.Paid {
		t.Fatalf("a repeat of the paid step is safe: %+v %v", d2, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders WHERE number = $1 AND status = 'paid' AND paid_at IS NOT NULL`, w.OrderNumber); n != 1 {
		t.Fatal("the order is paid")
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.order_lines l JOIN commerce.orders o ON o.id = l.order_id WHERE o.number = $1 AND l.batch_id IS NULL AND l.dispatch_by = $2::date`, w.OrderNumber, win.LeaveBy(time.Now()).Format(time.DateOnly)); n != 1 {
		t.Fatal("the Ready to ship line keeps the window's last working day")
	}
	if n := r.num(t, `SELECT coalesce(cardinality(l.piece_nos), 0) FROM commerce.order_lines l JOIN commerce.orders o ON o.id = l.order_id WHERE o.number = $1 AND l.batch_id = $2::uuid`, w.OrderNumber, batch); n != 1 {
		t.Fatal("the pre-order line holds its piece number")
	}
	if n := r.catalogNum(t, `SELECT stock_on_hand FROM catalog.variants WHERE id = $1::uuid`, ready); n != 1 {
		t.Fatalf("2 of 3 left the shelf, %d on hand", n)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.bag_lines l JOIN commerce.bags g ON g.id = l.bag_id JOIN commerce.orders o ON o.customer_id = g.customer_id WHERE o.number = $1`, w.OrderNumber); n != 0 {
		t.Fatal("bought pieces leave the bag")
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.payments p JOIN commerce.orders o ON o.id = p.order_id WHERE o.number = $1 AND p.status = 'captured'`, w.OrderNumber); n != 1 {
		t.Fatal("exactly one payment is captured")
	}

	// Your orders, the order page and Track your order (S9a-2), and nobody else's.
	book := &Book{Service: s, Records: PGStore{Pool: r.pool}}
	if list, err := book.Orders(ctx, tok); err != nil || len(list) != 1 || list[0].Number != w.OrderNumber || list[0].Pieces != 3 || !list[0].Test ||
		len(list[0].Items) != 2 || !list[0].CanCancel {
		t.Fatalf("your orders %+v %v", list, err)
	}
	page, err := book.Order(ctx, tok, w.OrderNumber)
	if err != nil || page.Address == nil || page.Address.City != "Test City" || page.Address.State != "Delhi" || len(page.Lines) != 2 || page.Total != 3*149900 ||
		page.PayMethod != "test" {
		t.Fatalf("order page %+v %v", page, err)
	}
	pieces := 0
	for _, l := range page.Lines {
		pieces += len(l.Pieces)
	}
	if pieces != 1 {
		t.Fatalf("the pre-order line shows its piece number, got %+v", page.Lines)
	}
	for _, l := range page.Lines {
		if l.VariantID == "" || l.Slug == "" {
			t.Fatalf("Buy again needs each line's piece and page: %+v", l)
		}
		if !l.Preorder && !l.Buyable {
			t.Fatalf("the ready piece has one left, so Buy again can add it: %+v", l)
		}
	}
	if !page.CanCancel {
		t.Fatal("a paid order that is not packed can be cancelled by its owner")
	}
	email := r.tag + "-a@account.invalid"
	if tr, err := book.Track(ctx, TrackRequest{Number: strings.ToLower(w.OrderNumber), Email: strings.ToUpper(email)}); err != nil || tr.Address != nil || tr.PayMethod != "" || tr.Number != w.OrderNumber {
		t.Fatalf("track %+v %v", tr, err)
	}
	if _, err := book.Track(ctx, TrackRequest{Number: w.OrderNumber, Email: "someone@else.invalid"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("track with another email: %v", err)
	}
	other, _ := r.shopper(t, "b", map[string]int{})
	if _, err := book.Order(ctx, other, w.OrderNumber); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper must not read this order: %v", err)
	}
	if list, err := book.Orders(ctx, other); err != nil || len(list) != 0 {
		t.Fatalf("another shopper's orders %+v %v", list, err)
	}
	// Live updates (S12g-2b): the owner's order page gets its order's room, nobody else gets any.
	var ownID string
	if err := r.pool.QueryRow(ctx, `SELECT id::text FROM commerce.orders WHERE number = $1`, w.OrderNumber).Scan(&ownID); err != nil {
		t.Fatal(err)
	}
	if room, err := book.LiveRoom(ctx, tok, strings.ToLower(w.OrderNumber)); err != nil || room.Room != "order-"+ownID {
		t.Fatalf("the owner's room %+v %v", room, err)
	}
	if _, err := book.LiveRoom(ctx, other, w.OrderNumber); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper must not join this order's room: %v", err)
	}
	if _, err := book.DeleteAddress(ctx, other, addr); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper must not remove this address: %v", err)
	}
	if _, err := book.SaveAddress(ctx, other, AddressInput{ID: addr, FullName: "X", Phone: "9876543210", Line1: "1", City: "C", StateCode: "07", Pincode: "110001"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper must not change this address: %v", err)
	}
	saved, err := book.SaveAddress(ctx, tok, AddressInput{FullName: "Test Two", Phone: "+91 98765 43211", Line1: "2 Test Road", City: "Test City", StateCode: "27", Pincode: "411001"})
	if err != nil || len(saved.Addresses) != 2 || saved.Saved == "" {
		t.Fatalf("save a second address %+v %v", saved, err)
	}
	if left, err := book.DeleteAddress(ctx, tok, saved.Saved); err != nil || len(left.Addresses) != 1 {
		t.Fatalf("remove it %+v %v", left, err)
	}

	// Help with this order (S10a1-3): the owner opens a ticket, the team replies, notes and closes, the shopper never
	// sees a note, a closed ticket takes no answer, and five tickets a day is the limit.
	if _, err := book.OpenTicket(ctx, tok, w.OrderNumber, TicketRequest{Topic: "lost", Body: "Hello"}); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("a topic not on the list is refused: %v", err)
	}
	if _, err := book.OpenTicket(ctx, other, w.OrderNumber, TicketRequest{Topic: "damaged", Body: "Hello"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper cannot ask about this order: %v", err)
	}
	helped, err := book.OpenTicket(ctx, tok, w.OrderNumber, TicketRequest{Topic: "damaged", Body: "  The belt came <b>scratched</b>.\r\n  "})
	if err != nil || len(helped.Tickets) != 1 || !strings.HasPrefix(helped.Tickets[0].Number, "T-") || helped.Tickets[0].State != "open" ||
		len(helped.Tickets[0].Messages) != 1 || helped.Tickets[0].Messages[0].Body != "The belt came <b>scratched</b>." {
		t.Fatalf("open a ticket %+v %v", helped.Tickets, err)
	}
	ticketNo := helped.Tickets[0].Number
	var ticketID string
	if err := r.pool.QueryRow(ctx, `SELECT id::text FROM commerce.order_tickets WHERE number = $1`, ticketNo).Scan(&ticketID); err != nil {
		t.Fatal(err)
	}
	staffActor := "mc:00000000-0000-4000-8000-000000000000"
	if err := book.TeamTicket(ctx, ticketID, "note", staffActor, "Called, sending a new one"); err != nil {
		t.Fatalf("note: %v", err)
	}
	if err := book.TeamTicket(ctx, ticketID, "reply", staffActor, "We are sorry. A new belt leaves us tomorrow."); err != nil {
		t.Fatalf("reply: %v", err)
	}
	seen, err := book.ReplyTicket(ctx, tok, w.OrderNumber, strings.ToLower(ticketNo), TicketReply{Body: "Thank you"})
	if err != nil || seen.Tickets[0].State != "open" || len(seen.Tickets[0].Messages) != 3 {
		t.Fatalf("the shopper answers and sees no note: %+v %v", seen.Tickets, err)
	}
	if err := book.TeamTicket(ctx, ticketID, "close", staffActor, "A new belt was sent."); err != nil {
		t.Fatalf("close: %v", err)
	}
	if _, err := book.ReplyTicket(ctx, tok, w.OrderNumber, ticketNo, TicketReply{Body: "One more"}); !errors.Is(err, ErrTicketClosed) {
		t.Fatalf("a closed ticket takes no answer: %v", err)
	}
	if err := book.TeamTicket(ctx, ticketID, "reply", staffActor, "Late"); !errors.Is(err, ErrTicketClosed) {
		t.Fatalf("nor a reply: %v", err)
	}
	if tr, err := book.Track(ctx, TrackRequest{Number: w.OrderNumber, Email: email}); err != nil || tr.Tickets != nil {
		t.Fatalf("Track your order never shows the tickets: %+v %v", tr.Tickets, err)
	}
	for i := 0; i < TicketsPerDay-1; i++ {
		if _, err := book.OpenTicket(ctx, tok, w.OrderNumber, TicketRequest{Topic: "other", Body: "Again"}); err != nil {
			t.Fatalf("ticket %d of the day: %v", i+2, err)
		}
	}
	if _, err := book.OpenTicket(ctx, tok, w.OrderNumber, TicketRequest{Topic: "other", Body: "Too many"}); !errors.Is(err, ErrTooManyTickets) {
		t.Fatalf("the sixth ticket of the day is refused: %v", err)
	}

	// Ask us a question (G4): anyone may ask with no order, the team's reply and close go to the asker by email, five a
	// day is the limit for one email, and the account's own questions go with it.
	asker := "test-asker-" + w.OrderNumber + "@example.invalid"
	var told []string
	book.NotifyQuestion = func(_ context.Context, id, kind string) { told = append(told, kind) }
	if n, err := book.Ask(ctx, QuestionRequest{Name: "Robot", Email: asker, Body: "Buy", Honeypot: "x"}); err != nil || n != "" {
		t.Fatalf("a robot is told nothing and nothing is kept: %q %v", n, err)
	}
	qNo, err := book.Ask(ctx, QuestionRequest{Name: " Test  Asker ", Email: strings.ToUpper(asker), Body: "Does the belt come in brown?"})
	if err != nil || !strings.HasPrefix(qNo, "T-") {
		t.Fatalf("ask: %q %v", qNo, err)
	}
	var qID string
	if err := r.pool.QueryRow(ctx, `SELECT id::text FROM commerce.order_tickets WHERE number = $1 AND order_id IS NULL AND name = 'Test Asker'`, qNo).Scan(&qID); err != nil {
		t.Fatal(err)
	}
	if err := book.TeamTicket(ctx, qID, "note", staffActor, "Ask the maker"); err != nil {
		t.Fatalf("note on a question: %v", err)
	}
	if err := book.TeamTicket(ctx, qID, "reply", staffActor, "Yes, from February."); err != nil {
		t.Fatalf("reply to a question: %v", err)
	}
	if row, err := (PGStore{Pool: r.pool}).q().QuestionForMail(ctx, uid(qID)); err != nil || row.Email != strings.ToLower(asker) || row.Reply != "Yes, from February." {
		t.Fatalf("the reply's email %+v %v", row, err)
	}
	if err := book.TeamTicket(ctx, qID, "close", staffActor, "Told about brown."); err != nil {
		t.Fatalf("close a question: %v", err)
	}
	if want := []string{MailQuestionOpened, MailQuestionReply, MailQuestionClosed}; !slices.Equal(told, want) {
		t.Fatalf("emails %v, want %v", told, want)
	}
	for i := 1; i < QuestionsPerDay; i++ {
		if _, err := book.Ask(ctx, QuestionRequest{Name: "Test", Email: asker, Body: "Again"}); err != nil {
			t.Fatalf("question %d of the day: %v", i+1, err)
		}
	}
	if _, err := book.Ask(ctx, QuestionRequest{Name: "Test", Email: asker, Body: "Too many"}); !errors.Is(err, ErrTooManyQuestions) {
		t.Fatalf("the sixth question of the day is refused: %v", err)
	}

	// Cancel order asks to cancel (S10a1-2): nobody else may, a made up reason is refused, a double tap asks once,
	// the order stays paid until someone decides.
	if _, err := book.Cancel(ctx, other, w.OrderNumber, CancelRequest{}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper must not cancel this order: %v", err)
	}
	if _, err := book.Cancel(ctx, tok, w.OrderNumber, CancelRequest{Reason: "because"}); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("a reason not on the list is refused: %v", err)
	}
	asked, err := book.Cancel(ctx, tok, w.OrderNumber, CancelRequest{Reason: "wrong_size"})
	if err != nil || asked.Status != "paid" || asked.CanCancel || asked.CancelRequestedAt == nil {
		t.Fatalf("ask to cancel %+v %v", asked, err)
	}
	if _, err := book.Cancel(ctx, tok, w.OrderNumber, CancelRequest{Reason: "wrong_size"}); err != nil {
		t.Fatalf("a second tap is fine: %v", err)
	}
	requests := func(state string) int {
		return r.num(t, `SELECT count(*)::int FROM commerce.cancel_requests c JOIN commerce.orders o ON o.id = c.order_id
		    WHERE o.number = $1 AND c.state = $2`, w.OrderNumber, state)
	}
	if n := requests("open"); n != 1 {
		t.Fatalf("one open request, found %d", n)
	}
	// The shopper keeps it, asks again, and the team marks it kept after a call.
	kept, err := book.Keep(ctx, tok, w.OrderNumber)
	if err != nil || kept.CancelRequestedAt != nil || !kept.CanCancel {
		t.Fatalf("keep my order %+v %v", kept, err)
	}
	if _, err := book.Keep(ctx, other, w.OrderNumber); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper must not keep this order: %v", err)
	}
	var orderID string
	if err := r.pool.QueryRow(ctx, `SELECT id::text FROM commerce.orders WHERE number = $1`, w.OrderNumber).Scan(&orderID); err != nil {
		t.Fatal(err)
	}
	if _, err := book.Cancel(ctx, tok, w.OrderNumber, CancelRequest{}); err != nil {
		t.Fatal(err)
	}
	staff := "mc:00000000-0000-4000-8000-000000000000"
	if ok, err := s.KeepForTeam(ctx, orderID, staff, "Called, keeps it"); err != nil || !ok {
		t.Fatalf("the team marks it kept: %v %v", ok, err)
	}
	if ok, err := s.KeepForTeam(ctx, orderID, staff, ""); err != nil || ok {
		t.Fatalf("nothing open is nothing to keep: %v %v", ok, err)
	}
	if n := requests("kept"); n != 2 {
		t.Fatalf("two kept requests, found %d", n)
	}
	// Asked again, nobody acts for a day: the sweep accepts it and refunds in full.
	if _, err := book.Cancel(ctx, tok, w.OrderNumber, CancelRequest{Reason: "wrong_size"}); err != nil {
		t.Fatal(err)
	}
	if n, err := s.acceptDue(ctx); err != nil || n != 0 {
		t.Fatalf("a fresh request is not due: %d %v", n, err)
	}
	s.Now = func() time.Time { return time.Now().Add(AcceptAfter + time.Minute) }
	// The dev database is shared, so other open requests may be due too; this order's outcome is what is checked.
	if n, err := s.acceptDue(ctx); n < 1 {
		t.Fatalf("the day old request is accepted: %d %v", n, err)
	}
	s.Now = nil
	gone, err := book.Order(ctx, tok, w.OrderNumber)
	if err != nil || gone.Status != "cancelled" || gone.Refund != "processed" || gone.CancelledAt == nil || gone.CancelRequestedAt != nil {
		t.Fatalf("accepted %+v %v", gone, err)
	}
	if n := requests("accepted"); n != 1 {
		t.Fatalf("one accepted request, found %d", n)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.order_events h JOIN commerce.orders o ON o.id = h.order_id
	    WHERE o.number = $1 AND h.to_status = 'cancelled' AND h.note = $2`, w.OrderNumber, acceptNote("Ordered the wrong size")); n != 1 {
		t.Fatalf("the history says why it was cancelled, found %d", n)
	}

	// Mission Control's Cancel and refund on the same order finds the same refund; the piece goes back to the
	// batch, the stock to the shelf.
	row, err := s.Refund(ctx, orderID, "Test refund", "mc:00000000-0000-4000-8000-000000000000")
	if err != nil || row.Status != "processed" {
		t.Fatalf("refund %+v %v", row, err)
	}
	if _, err := s.Refund(ctx, orderID, "Test refund", "mc:00000000-0000-4000-8000-000000000000"); err != nil {
		t.Fatalf("a repeat finds the same refund: %v", err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.refunds WHERE order_id = $1::uuid`, orderID); n != 1 {
		t.Fatalf("refunds = %d, want 1", n)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.vouchers WHERE order_id = $1::uuid`, orderID); n != 0 {
		t.Fatalf("a test order takes no receipt or refund voucher, got %d", n)
	}
	if n := r.catalogNum(t, `SELECT count(*)::int FROM catalog.batch_pieces WHERE batch_id = $1::uuid AND state = 'held'`, batch); n != 0 {
		t.Fatal("the piece number is free again")
	}
	if n := r.catalogNum(t, `SELECT stock_on_hand FROM catalog.variants WHERE id = $1::uuid`, ready); n != 3 {
		t.Fatalf("the stock is back, %d on hand", n)
	}
}

func TestDBBatchFilledWhilePayingIsRefunded(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	pre, batch := r.product(t, "preorder", 0, 1)
	tok, addr := r.shopper(t, "b", map[string]int{pre: 1})
	s := r.service()
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: 149900})
	if err != nil {
		t.Fatal(err)
	}
	// Someone else is given the last piece while this shopper pays.
	if _, err := r.pool.Exec(ctx, `SELECT catalog.reserve_batch_pieces(gen_random_uuid(), $1::uuid, $2::uuid, 1)`, batch, pre); err != nil {
		t.Fatal(err)
	}
	d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"})
	if err != nil || d.Paid || !d.Refunded {
		t.Fatalf("%+v %v", d, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders o JOIN commerce.refunds f ON f.order_id = o.id
		WHERE o.number = $1 AND o.status = 'cancelled' AND f.status = 'processed' AND f.actor = 'store'`, w.OrderNumber); n != 1 {
		t.Fatal("the order is cancelled and refunded in full")
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.payments p JOIN commerce.orders o ON o.id = p.order_id WHERE o.number = $1 AND p.status = 'captured'`, w.OrderNumber); n != 1 {
		t.Fatal("the money taken is recorded")
	}
}

func TestDBUnpaidOrdersAreLetGo(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 1, 0)
	tok, addr := r.shopper(t, "c", map[string]int{ready: 1})
	s := r.service()
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: 149900})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET hold_expires_at = now() - interval '2 hours' WHERE number = $1 AND email::text LIKE 'test-chk-%'`, w.OrderNumber); err != nil {
		t.Fatal(err)
	}
	if n, err := s.Sweep(ctx); err != nil || n < 1 {
		t.Fatalf("sweep %d %v", n, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders WHERE number = $1 AND status = 'cancelled'`, w.OrderNumber); n != 1 {
		t.Fatal("the unpaid order is let go")
	}
	if n := r.num(t, `SELECT available FROM catalog_public.variants_v2 WHERE id = $1::uuid`, ready); n != 1 {
		t.Fatal("its piece is back on sale")
	}
	// A payment arriving after that is taken back in full.
	d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"})
	if err != nil || !d.Refunded {
		t.Fatalf("late payment %+v %v", d, err)
	}
}
