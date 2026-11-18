package checkout

import (
	"context"
	"sync"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
)

// Database proofs that no order is paid without money of its own kind, and that no paid order is lost.

// orderOf reads an order's id and payment row id for a provider order id.
func (r *dbRig) orderOf(t *testing.T, number string) string {
	t.Helper()
	var id string
	if err := r.pool.QueryRow(context.Background(), `SELECT id::text FROM commerce.orders WHERE number = $1`, number).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestDBARealOrderIsNeverPaidWithTestMoney(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 2, 0)
	tok, addr := r.shopper(t, "d", map[string]int{ready: 1})
	s := r.service()
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: 149900})
	if err != nil {
		t.Fatal(err)
	}
	// As if the order had been placed for real money while its payment is the test window's.
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET pay_engine = 'razorpay', pay_mode = 'live', is_test = false
		WHERE number = $1 AND email::text LIKE 'test-chk-%'`, w.OrderNumber); err != nil {
		t.Fatal(err)
	}
	d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"})
	if err != nil || d.Paid || !d.Refunded {
		t.Fatalf("a test payment for a real order: %+v %v", d, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders WHERE number = $1 AND status = 'cancelled' AND paid_at IS NULL`, w.OrderNumber); n != 1 {
		t.Fatal("the real order is never marked paid")
	}
	if n := r.catalogNum(t, `SELECT stock_on_hand FROM catalog.variants WHERE id = $1::uuid`, ready); n != 2 {
		t.Fatalf("no stock left the shelf, %d on hand", n)
	}
}

func TestDBTwoPaymentsForOneOrderChargeOnce(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 2, 0)
	tok, addr := r.shopper(t, "e", map[string]int{ready: 1})
	s := r.service()
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: 149900})
	if err != nil {
		t.Fatal(err)
	}
	// A second payment opened for the same order (a second tab), then both paid at the same moment.
	orderID := r.orderOf(t, w.OrderNumber)
	second := "sim_order_" + hexRand(8)
	if err := (PGStore{Pool: r.pool}).AddPayment(ctx, orderID, payments.Simulator(), second, 149900); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	results := make([]Done, 2)
	errs := make([]error, 2)
	for i, prov := range []string{w.ProviderOrderID, second} {
		wg.Add(1)
		go func(i int, prov string) {
			defer wg.Done()
			results[i], errs[i] = s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: prov, Outcome: "paid"})
		}(i, prov)
	}
	wg.Wait()
	if errs[0] != nil || errs[1] != nil {
		t.Fatalf("errors %v %v", errs[0], errs[1])
	}
	paid, refunded := 0, 0
	for _, d := range results {
		if d.Paid {
			paid++
		}
		if d.Refunded {
			refunded++
		}
	}
	if paid != 1 || refunded != 1 {
		t.Fatalf("one payment pays, the other is refunded: %+v", results)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders WHERE id = $1::uuid AND status = 'paid'`, orderID); n != 1 {
		t.Fatal("the order stays paid")
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.refunds WHERE order_id = $1::uuid AND status = 'processed'`, orderID); n != 1 {
		t.Fatal("the extra payment is refunded in full")
	}
	if n := r.catalogNum(t, `SELECT stock_on_hand FROM catalog.variants WHERE id = $1::uuid`, ready); n != 1 {
		t.Fatalf("one piece left the shelf, %d on hand", n)
	}
}

func TestDBTheSweepNeverCancelsAPaidOrder(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 1, 0)
	tok, addr := r.shopper(t, "f", map[string]int{ready: 1})
	s := r.service()
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: 149900})
	if err != nil {
		t.Fatal(err)
	}
	if d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil || !d.Paid {
		t.Fatalf("%+v %v", d, err)
	}
	// The sweep picked this order before it was paid and only now gets to it.
	done, err := (PGStore{Pool: r.pool}).CancelUnpaid(ctx, r.orderOf(t, w.OrderNumber), "Payment not received in time")
	if err != nil || done {
		t.Fatalf("a paid order is never let go: %v %v", done, err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders WHERE number = $1 AND status = 'paid'`, w.OrderNumber); n != 1 {
		t.Fatal("the order is still paid")
	}
}

func TestDBAPaymentNotInRupeesIsRefunded(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 1, 0)
	tok, addr := r.shopper(t, "g", map[string]int{ready: 1})
	s := r.service()
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: 149900})
	if err != nil {
		t.Fatal(err)
	}
	for _, cur := range []string{"USD", ""} {
		res, err := (PGStore{Pool: r.pool}).MarkPaid(ctx, Capture{ProviderOrderID: w.ProviderOrderID, ProviderPaymentID: "sim_pay_" + hexRand(6), AmountPaise: 149900, Currency: cur})
		if err != nil || res.Outcome != OutcomeNeedsRefund {
			t.Fatalf("currency %q: %+v %v", cur, res, err)
		}
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.orders WHERE number = $1 AND paid_at IS NULL`, w.OrderNumber); n != 1 {
		t.Fatal("an order paid in another currency is never marked paid")
	}
}
