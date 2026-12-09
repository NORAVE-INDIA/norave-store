package checkout

import (
	"context"
	"errors"
	"strings"
	"testing"
)

// TestDBSettleReturn (5b5): a request with a boot for another size and a damaged belt cannot be settled before it is
// back; once back, the belt is refunded only what was paid for it and the boot's held size is sent on an exchange
// order with nothing to pay (paid at once, the size taken out of stock), which can be neither cancelled nor returned;
// asked again it answers the same and refunds nothing more. Off unless NORAVE_DB_TESTS=1.
func TestDBSettleReturn(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	boot, _ := r.product(t, "ready", 3, 0)
	belt, _ := r.product(t, "ready", 2, 0)
	large := r.q(t, r.catalog, `INSERT INTO catalog.variants (product_id, sku, size, price_paise, stock_on_hand, status)
		SELECT product_id, $2, 'L', 149900, 1, 'active' FROM catalog.variants WHERE id = $1::uuid RETURNING id::text`, boot, "TEST-"+strings.ToUpper(hexRand(4)))
	s := r.service()
	book := &Book{Service: s, Records: PGStore{Pool: r.pool}}
	tok, addr := r.shopper(t, "settle", map[string]int{boot: 2, belt: 1})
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
	page, err := book.AskReturn(ctx, tok, w.OrderNumber, ReturnAsk{Lines: []ReturnAskLine{
		{VariantID: boot, Quantity: 1, Reason: "size", NewVariantID: large},
		{VariantID: belt, Quantity: 1, Reason: "damaged"},
	}, Photos: []string{testPhoto(t, 400, 300)}})
	if err != nil {
		t.Fatal(err)
	}
	orderID, number := r.q(t, r.storeMg, `SELECT id::text FROM commerce.orders WHERE number = $1`, w.OrderNumber), page.Returns[0].Number
	const actor = "mc:00000000-0000-4000-8000-000000000000"
	lineOf := func(variant string) string {
		return r.q(t, r.storeMg, `SELECT rl.id::text FROM commerce.return_lines rl JOIN commerce.order_lines ol ON ol.id = rl.order_line_id
			JOIN commerce.return_requests rr ON rr.id = rl.request_id WHERE rr.number = $1 AND ol.variant_id = $2::uuid`, number, variant)
	}
	ask := SettleAsk{Actor: actor, Lines: []SettleLine{{Line: lineOf(boot), Outcome: "new_size"}, {Line: lineOf(belt), Outcome: "refund"}}}

	// Not back yet.
	if err := book.TeamReturn(ctx, orderID, number, "approve", actor, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := book.TeamSettleReturn(ctx, orderID, number, ask); !errors.Is(err, ErrSettleMoved) {
		t.Fatalf("settled before it is back: %v", err)
	}
	if err := book.TeamReturn(ctx, orderID, number, "arrived", actor, ""); err != nil {
		t.Fatal(err)
	}
	// Every piece together; a new size only for a piece that asked for one; a send back needs its reason.
	if _, err := book.TeamSettleReturn(ctx, orderID, number, SettleAsk{Actor: actor, Lines: ask.Lines[:1]}); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("one piece left out: %v", err)
	}
	wrong := SettleAsk{Actor: actor, Lines: []SettleLine{{Line: lineOf(boot), Outcome: "new_size"}, {Line: lineOf(belt), Outcome: "new_size"}}}
	if _, err := book.TeamSettleReturn(ctx, orderID, number, wrong); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("a new size for a damaged belt: %v", err)
	}
	back := SettleAsk{Actor: actor, Lines: []SettleLine{{Line: lineOf(boot), Outcome: "new_size"}, {Line: lineOf(belt), Outcome: "send_back"}}}
	if _, err := book.TeamSettleReturn(ctx, orderID, number, back); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("sent back with no reason: %v", err)
	}

	out, err := book.TeamSettleReturn(ctx, orderID, number, ask)
	if err != nil || out.State != "settled" || out.RefundPaise != 149900 || out.Refund != "processed" || out.ExchangeNumber == "" || out.Again {
		t.Fatalf("settle: %+v %v", out, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.refunds f JOIN commerce.return_requests rr ON rr.id = f.return_id
	    WHERE rr.number = $1 AND f.amount_paise = 149900 AND f.status = 'processed'`, number); n != 1 {
		t.Fatalf("one refund of the belt, found %d", n)
	}
	// The exchange order: paid at once with nothing to pay, size L taken out of stock under its hold.
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders o JOIN commerce.order_lines l ON l.order_id = o.id
	    WHERE o.number = $1 AND o.status = 'paid' AND o.total_paise = 0 AND o.discount_paise = o.subtotal_paise AND o.subtotal_paise = 149900
	      AND l.variant_id = $2::uuid AND l.size = 'L' AND l.quantity = 1 AND NOT l.sent_back`, out.ExchangeNumber, large); n != 1 {
		t.Fatalf("the exchange order, found %d", n)
	}
	if n := r.catalogNum(t, `SELECT stock_on_hand FROM catalog.variants WHERE id = $1::uuid`, large); n != 0 {
		t.Fatalf("size L left stock, %d on hand", n)
	}
	page, err = book.Order(ctx, tok, w.OrderNumber)
	if err != nil || page.Returns[0].State != "settled" || page.Returns[0].ExchangeNumber != out.ExchangeNumber || page.Returns[0].Refund != "processed" {
		t.Fatalf("the first order's page: %+v %v", page.Returns, err)
	}
	if page.Refund != "" {
		t.Fatalf("a piece's refund is not the order's refund: %q", page.Refund)
	}
	ex, err := book.Order(ctx, tok, out.ExchangeNumber)
	if err != nil || ex.ExchangeOf != w.OrderNumber || ex.CanCancel || ex.Total != 0 {
		t.Fatalf("the exchange order's page: %+v %v", ex.OrderLine, err)
	}
	if _, err := book.Cancel(ctx, tok, out.ExchangeNumber, CancelRequest{Reason: "changed_mind"}); !errors.Is(err, ErrCannotCancel) {
		t.Fatalf("an exchange order cancelled for a refund: %v", err)
	}
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET status = 'delivered', delivered_at = now() WHERE number = $1`, out.ExchangeNumber); err != nil {
		t.Fatal(err)
	}
	if _, err := book.AskReturn(ctx, tok, out.ExchangeNumber, ReturnAsk{Lines: []ReturnAskLine{{VariantID: large, Quantity: 1, Reason: "size", NewVariantID: boot}}}); !errors.Is(err, ErrReturnClosed) {
		t.Fatalf("an exchange order returned again: %v", err)
	}

	// Asked again: the same answer, nothing refunded twice.
	again, err := book.TeamSettleReturn(ctx, orderID, number, ask)
	if err != nil || !again.Again || again.RefundPaise != 149900 || again.ExchangeNumber != out.ExchangeNumber || again.State != "settled" {
		t.Fatalf("again: %+v %v", again, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.refunds f JOIN commerce.orders o ON o.id = f.order_id WHERE o.number = $1`, w.OrderNumber); n != 1 {
		t.Fatalf("one refund after asking again, found %d", n)
	}
	// The store's own role cannot let a size go for a piece that was not settled another way.
	if _, err := r.pool.Exec(ctx, `SELECT commerce.release_settled_hold($1::uuid)`, lineOf(boot)); err == nil || !strings.Contains(err.Error(), "NOT_ALLOWED") {
		t.Fatalf("a sent size let go: %v", err)
	}
}
