package checkout

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

// TestDBReturnOrExchange (Phase 5b1): on a delivered order a shopper asks for another size, which is held at once;
// a second request waits until the first is called off, which lets the size go; a size that is gone undoes the
// request; damaged pieces keep their photo; after the 7 days nothing can be asked; and the store's own role can
// never hold stock for weeks by itself. Off unless NORAVE_DB_TESTS=1.
func TestDBReturnOrExchange(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	boot, _ := r.product(t, "ready", 2, 0)
	belt, _ := r.product(t, "ready", 2, 0)
	// The boot's other size: the same piece and colour, one in stock.
	large := r.q(t, r.catalog, `INSERT INTO catalog.variants (product_id, sku, size, price_paise, stock_on_hand, status)
		SELECT product_id, $2, 'L', 149900, 1, 'active' FROM catalog.variants WHERE id = $1::uuid RETURNING id::text`, boot, "TEST-"+strings.ToUpper(hexRand(4)))
	s := r.service()
	book := &Book{Service: s, Records: PGStore{Pool: r.pool}}
	tok, addr := r.shopper(t, "ret", map[string]int{boot: 1, belt: 1})
	sum, err := s.Start(ctx, tok, "", "")
	if err != nil {
		t.Fatal(err)
	}
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: sum.Plan.TotalPaise})
	if err != nil {
		t.Fatal(err)
	}
	if d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil || !d.Paid {
		t.Fatalf("paid %+v %v", d, err)
	}
	available := func() int {
		return r.num(t, `SELECT available FROM catalog_public.variants_v1 WHERE id = $1::uuid`, large)
	}

	// Not delivered yet: nothing to ask, and the page offers nothing.
	ask := ReturnAsk{Lines: []ReturnAskLine{{VariantID: boot, Quantity: 1, Reason: "size", NewVariantID: large}}}
	if _, err := book.AskReturn(ctx, tok, w.OrderNumber, ask); !errors.Is(err, ErrReturnClosed) {
		t.Fatalf("before delivery: %v", err)
	}
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET status = 'delivered', delivered_at = now() - interval '2 days' WHERE number = $1`, w.OrderNumber); err != nil {
		t.Fatal(err)
	}
	page, err := book.Order(ctx, tok, w.OrderNumber)
	if err != nil || !page.CanReturn || page.ReturnUntil == nil || page.ReturnsClosed {
		t.Fatalf("delivered two days ago, a request can be made: %+v %v", page, err)
	}
	for _, l := range page.Lines {
		if l.VariantID == boot && (len(l.Sizes) != 1 || l.Sizes[0].VariantID != large || l.Sizes[0].Size != "L" || !l.Sizes[0].Available) {
			t.Fatalf("the boot offers size L: %+v", l.Sizes)
		}
	}

	// Another size: held at once, the page follows the request.
	page, err = book.AskReturn(ctx, tok, w.OrderNumber, ask)
	if err != nil || len(page.Returns) != 1 || page.Returns[0].State != "asked" || page.CanReturn || page.Returns[0].Lines[0].NewSize != "L" {
		t.Fatalf("ask: %+v %v", page.Returns, err)
	}
	first := page.Returns[0].Number
	if n := available(); n != 0 {
		t.Fatalf("size L is held, %d left", n)
	}
	if n := r.catalogNum(t, `SELECT count(*)::int FROM catalog.stock_reservations WHERE variant_id = $1::uuid AND status = 'active'
	    AND session_key = 'exchange' AND expires_at > now() + interval '20 days'`, large); n != 1 {
		t.Fatalf("one hold for three weeks, found %d", n)
	}
	// One request at a time.
	photo := testPhoto(t, 400, 300)
	damaged := ReturnAsk{Lines: []ReturnAskLine{{VariantID: belt, Quantity: 1, Reason: "damaged"}}, Photos: []string{photo}}
	if _, err := book.AskReturn(ctx, tok, w.OrderNumber, damaged); !errors.Is(err, ErrReturnOpen) {
		t.Fatalf("a second request while one is in progress: %v", err)
	}

	// Calling it off lets the size go; twice is refused in words.
	if page, err = book.CallOffReturn(ctx, tok, w.OrderNumber, strings.ToLower(first)); err != nil || page.Returns[0].State != "called_off" || !page.CanReturn {
		t.Fatalf("call off: %+v %v", page.Returns, err)
	}
	if n := available(); n != 1 {
		t.Fatalf("size L is back on sale, %d", n)
	}
	if _, err := book.CallOffReturn(ctx, tok, w.OrderNumber, first); !errors.Is(err, ErrCannotCallOff) {
		t.Fatalf("calling off twice: %v", err)
	}

	// A size that is gone undoes the whole request.
	if _, err := r.catalog.Exec(ctx, `UPDATE catalog.variants SET stock_on_hand = 0 WHERE id = $1::uuid`, large); err != nil {
		t.Fatal(err)
	}
	if _, err := book.AskReturn(ctx, tok, w.OrderNumber, ask); !errors.Is(err, ErrSizeGone) {
		t.Fatalf("a size that is gone: %v", err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.return_requests rr JOIN commerce.orders o ON o.id = rr.order_id WHERE o.number = $1`, w.OrderNumber); n != 1 {
		t.Fatalf("nothing is left of the refused request, %d requests", n)
	}

	// A damaged piece with its photo.
	if page, err = book.AskReturn(ctx, tok, w.OrderNumber, damaged); err != nil || page.Returns[0].Photos != 1 || page.Returns[0].Lines[0].Reason != "damaged" {
		t.Fatalf("damaged: %+v %v", page.Returns, err)
	}
	// Track your order never shows it.
	if tr, err := book.Track(ctx, TrackRequest{Number: w.OrderNumber, Email: r.tag + "-ret@account.invalid"}); err != nil || tr.Returns != nil || tr.CanReturn {
		t.Fatalf("track shows returns: %+v %v", tr.Returns, err)
	}
	if _, err := book.CallOffReturn(ctx, tok, w.OrderNumber, page.Returns[0].Number); err != nil {
		t.Fatal(err)
	}

	// The store's own role can never hold stock by itself, nor hold for a request that is not waiting.
	if _, err := r.pool.Exec(ctx, `SELECT catalog.hold_for_exchange(uuidv7(), $1::uuid, 1, 21)`, belt); err == nil || !strings.Contains(err.Error(), "permission denied") {
		t.Fatalf("the store held stock by itself: %v", err)
	}
	if _, err := r.pool.Exec(ctx, `SELECT commerce.hold_return_sizes(rr.id) FROM commerce.return_requests rr JOIN commerce.orders o ON o.id = rr.order_id
	    WHERE o.number = $1 LIMIT 1`, w.OrderNumber); err == nil || !strings.Contains(err.Error(), "NOT_ALLOWED") {
		t.Fatalf("a hold for a called off request: %v", err)
	}

	// After the seventh day IST, nothing more.
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET delivered_at = now() - interval '9 days' WHERE number = $1`, w.OrderNumber); err != nil {
		t.Fatal(err)
	}
	if _, err := book.AskReturn(ctx, tok, w.OrderNumber, damaged); !errors.Is(err, ErrReturnClosed) {
		t.Fatalf("after the window: %v", err)
	}
	if page, err = book.Order(ctx, tok, w.OrderNumber); err != nil || page.CanReturn || !page.ReturnsClosed || len(page.Returns) != 2 {
		t.Fatalf("after the window the page offers nothing and keeps the history: %+v %v", page, err)
	}
}

// TestDBTeamAnswersReturn (5b2): Mission Control approves a waiting request once, then refuses it with words the
// shopper reads on the order page, which lets the held size go back on sale; a request already answered is refused
// in words. Off unless NORAVE_DB_TESTS=1.
func TestDBTeamAnswersReturn(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	boot, _ := r.product(t, "ready", 2, 0)
	large := r.q(t, r.catalog, `INSERT INTO catalog.variants (product_id, sku, size, price_paise, stock_on_hand, status)
		SELECT product_id, $2, 'L', 149900, 1, 'active' FROM catalog.variants WHERE id = $1::uuid RETURNING id::text`, boot, "TEST-"+strings.ToUpper(hexRand(4)))
	s := r.service()
	book := &Book{Service: s, Records: PGStore{Pool: r.pool}}
	tok, addr := r.shopper(t, "team", map[string]int{boot: 1})
	sum, err := s.Start(ctx, tok, "", "")
	if err != nil {
		t.Fatal(err)
	}
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: sum.Plan.TotalPaise})
	if err != nil {
		t.Fatal(err)
	}
	if d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil || !d.Paid {
		t.Fatalf("paid %+v %v", d, err)
	}
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET status = 'delivered', delivered_at = now() - interval '1 day' WHERE number = $1`, w.OrderNumber); err != nil {
		t.Fatal(err)
	}
	page, err := book.AskReturn(ctx, tok, w.OrderNumber, ReturnAsk{Lines: []ReturnAskLine{{VariantID: boot, Quantity: 1, Reason: "size", NewVariantID: large}}})
	if err != nil {
		t.Fatal(err)
	}
	orderID, number := r.q(t, r.storeMg, `SELECT id::text FROM commerce.orders WHERE number = $1`, w.OrderNumber), page.Returns[0].Number
	const actor = "mc:00000000-0000-4000-8000-000000000000"
	available := func() int {
		return r.num(t, `SELECT available FROM catalog_public.variants_v1 WHERE id = $1::uuid`, large)
	}

	if err := book.TeamReturn(ctx, orderID, number, "approve", actor, ""); err != nil {
		t.Fatalf("approve: %v", err)
	}
	if err := book.TeamReturn(ctx, orderID, number, "approve", actor, ""); !errors.Is(err, ErrReturnMoved) {
		t.Fatalf("approving twice: %v", err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.return_requests WHERE number = $1 AND state = 'approved' AND decided_by = $2 AND decided_at IS NOT NULL`, number, actor); n != 1 {
		t.Fatal("the approval names who decided and when")
	}
	if n := available(); n != 0 {
		t.Fatalf("an approved exchange keeps its size held, %d free", n)
	}

	reason := "The photos show the piece was worn."
	if err := book.TeamReturn(ctx, orderID, number, "refuse", actor, reason); err != nil {
		t.Fatalf("refuse: %v", err)
	}
	if page, err = book.Order(ctx, tok, w.OrderNumber); err != nil || page.Returns[0].State != "refused" || page.Returns[0].RefuseReason != reason || page.Returns[0].ClosedAt == nil {
		t.Fatalf("the shopper reads the refusal: %+v %v", page.Returns, err)
	}
	if n := available(); n != 1 {
		t.Fatalf("a refused exchange lets its size go, %d free", n)
	}
	if err := book.TeamReturn(ctx, orderID, number, "refuse", actor, reason); !errors.Is(err, ErrReturnMoved) {
		t.Fatalf("refusing twice: %v", err)
	}
	if err := book.TeamReturn(ctx, orderID, "R-999999999", "approve", actor, ""); !errors.Is(err, ErrReturnMoved) {
		t.Fatalf("a request that is not there: %v", err)
	}

	// 5b3: asked again, approved, then the pickup is booked; the first booking emails, a repeat only takes a day.
	if page, err = book.AskReturn(ctx, tok, w.OrderNumber, ReturnAsk{Lines: []ReturnAskLine{{VariantID: boot, Quantity: 1, Reason: "size", NewVariantID: large}}}); err != nil {
		t.Fatal(err)
	}
	again := page.Returns[0].Number
	pickup := ReturnPickup{Courier: "Delhivery", Tracking: "TEST" + strings.ToUpper(hexRand(6))}
	if err := book.TeamReturnPickup(ctx, orderID, again, actor, pickup); !errors.Is(err, ErrPickupMoved) {
		t.Fatalf("a pickup before the approval: %v", err)
	}
	if err := book.TeamReturn(ctx, orderID, again, "approve", actor, ""); err != nil {
		t.Fatal(err)
	}
	pg := PGStore{Pool: r.pool}
	first, err := pg.TeamReturnPickup(ctx, orderID, again, pickup)
	if err != nil || !first {
		t.Fatalf("booked: first %v, %v", first, err)
	}
	day := time.Now().AddDate(0, 0, 2).Truncate(24 * time.Hour)
	if first, err = pg.TeamReturnPickup(ctx, orderID, again, ReturnPickup{Courier: "Delhivery", Tracking: strings.ToLower(pickup.Tracking), On: &day}); err != nil || first {
		t.Fatalf("the same pickup again: first %v, %v", first, err)
	}
	if err := book.TeamReturnPickup(ctx, orderID, again, actor, ReturnPickup{Courier: "Delhivery", Tracking: "TEST-OTHER1"}); !errors.Is(err, ErrPickupMoved) {
		t.Fatalf("another tracking number: %v", err)
	}
	if page, err = book.Order(ctx, tok, w.OrderNumber); err != nil {
		t.Fatal(err)
	}
	got := page.Returns[0]
	if got.State != "pickup_booked" || got.PickupCourier != "Delhivery" || got.PickupTracking != pickup.Tracking || got.PickupOn == nil || *got.PickupOn != day.Format(time.DateOnly) {
		t.Fatalf("the shopper reads the pickup: %+v", got)
	}
	if err := book.TeamReturn(ctx, orderID, again, "refuse", actor, reason); !errors.Is(err, ErrReturnMoved) {
		t.Fatalf("refusing a booked pickup: %v", err)
	}
	if _, err := book.CallOffReturn(ctx, tok, w.OrderNumber, again); err == nil {
		t.Fatal("a booked pickup cannot be called off by the shopper")
	}
	if n := available(); n != 0 {
		t.Fatalf("a booked exchange keeps its size held, %d free", n)
	}

	// 5b4: the team checks the first piece, so the request is with us; a second check of the same request is fine.
	for i := 0; i < 2; i++ {
		if err := book.TeamReturn(ctx, orderID, again, "arrived", actor, ""); err != nil {
			t.Fatalf("arrived %d: %v", i, err)
		}
	}
	if page, err = book.Order(ctx, tok, w.OrderNumber); err != nil || page.Returns[0].State != "arrived" {
		t.Fatalf("the shopper reads it reached us: %+v %v", page.Returns, err)
	}
	if n := available(); n != 0 {
		t.Fatalf("an arrived exchange keeps its size held, %d free", n)
	}
	if err := book.TeamReturn(ctx, orderID, number, "arrived", actor, ""); !errors.Is(err, ErrReturnMoved) {
		t.Fatalf("a refused request cannot arrive: %v", err)
	}
}
