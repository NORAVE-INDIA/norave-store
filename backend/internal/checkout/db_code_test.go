package checkout

import (
	"context"
	"strings"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
)

// TestDBCheckoutWithACode (Phase 7, 7b1): a code made in Mission Control comes off at checkout in whole rupees, the
// order and its line keep the saving and the code, the last use is taken once, a shopper's own retry is never
// refused, and a code used up is refused at Pay in words. Off unless NORAVE_DB_TESTS=1.
func TestDBCheckoutWithACode(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 5, 0)
	text := "TEST-" + strings.ToUpper(hexRand(4))
	codeID := r.q(t, r.catalog, `INSERT INTO catalog.discount_codes (code, kind, value, max_uses, max_per_person, created_by_name, updated_by_name)
		VALUES ($1, 'percent', 1000, 1, 1, 'Test', 'Test') RETURNING id::text`, text)
	t.Cleanup(func() {
		_, _ = r.catalog.Exec(context.Background(), `UPDATE catalog.discount_codes SET active = false WHERE id = $1::uuid`, codeID)
	})
	s := r.service()
	tokA, addrA := r.shopper(t, "a", map[string]int{ready: 1})
	tokB, addrB := r.shopper(t, "b", map[string]int{ready: 1})

	sum, err := s.Start(ctx, tokA, "", strings.ToLower(text))
	if err != nil || sum.Plan.Code != text || sum.Plan.DiscountPaise != 14900 || sum.Plan.TotalPaise != 135000 {
		t.Fatalf("start with the code: %+v %v", sum.Plan, err)
	}
	w, err := s.Pay(ctx, tokA, PayRequest{AddressID: addrA, Key: "test-key-" + hexRand(8), Total: 135000, Code: text})
	if err != nil {
		t.Fatalf("pay with the code: %v", err)
	}
	var disc, line, total int
	var kept string
	if err := r.pool.QueryRow(ctx, `SELECT o.discount_paise::int, o.total_paise::int, o.code, l.discount_paise::int
		FROM commerce.orders o JOIN commerce.order_lines l ON l.order_id = o.id WHERE o.number = $1`, w.OrderNumber).Scan(&disc, &total, &kept, &line); err != nil {
		t.Fatal(err)
	}
	if disc != 14900 || line != 14900 || total != 135000 || kept != text {
		t.Fatalf("the order keeps %d off (line %d), total %d, code %q", disc, line, total, kept)
	}

	// The same shopper trying again (a new checkout) is never refused: their own unpaid try does not count against them.
	w2, err := s.Pay(ctx, tokA, PayRequest{AddressID: addrA, Key: "test-key-" + hexRand(8), Total: 135000, Code: text})
	if err != nil {
		t.Fatalf("a second try by the same shopper: %v", err)
	}
	if d, err := s.Simulate(ctx, tokA, SimulateRequest{ProviderOrderID: w2.ProviderOrderID, Outcome: "paid"}); err != nil || !d.Paid {
		t.Fatalf("paid %+v %v", d, err)
	}
	// The first try is then paid too, late: the code's one use is taken, so that money goes back.
	if d, err := s.Simulate(ctx, tokA, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil || d.Paid || !d.Refunded {
		t.Fatalf("a late payment on a used code = %+v %v, want refunded", d, err)
	}
	if st := r.q(t, r.storeMg, `SELECT status FROM commerce.orders WHERE number = $1`, w.OrderNumber); st != "cancelled" {
		t.Errorf("the late order is %s, want cancelled for its refund", st)
	}

	// The code allowed one use, and it is taken: another shopper sees the saving but is refused at Pay, in words.
	sumB, err := s.Start(ctx, tokB, "", text)
	if err != nil || sumB.Plan.DiscountPaise != 14900 {
		t.Fatalf("start for the second shopper: %+v %v", sumB.Plan, err)
	}
	_, err = s.Pay(ctx, tokB, PayRequest{AddressID: addrB, Key: "test-key-" + hexRand(8), Total: 135000, Code: text})
	if words, ok := IsCodeRefused(err); !ok || words != codes.WordsUsedUp {
		t.Fatalf("a used up code at Pay = %v", err)
	}
	// Without the code the second shopper pays the full price as before.
	if _, err := s.Pay(ctx, tokB, PayRequest{AddressID: addrB, Key: "test-key-" + hexRand(8), Total: 149900}); err != nil {
		t.Fatalf("paying without the code: %v", err)
	}
}

// TestDBCodeLastUseGoesOnce: five shoppers pay at the same moment for a code with one use left; exactly one gets it,
// the others are told it is used up. Off unless NORAVE_DB_TESTS=1.
func TestDBCodeLastUseGoesOnce(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 10, 0)
	text := "TEST-" + strings.ToUpper(hexRand(4))
	codeID := r.q(t, r.catalog, `INSERT INTO catalog.discount_codes (code, kind, value, max_uses, created_by_name, updated_by_name)
		VALUES ($1, 'percent', 1000, 1, 'Test', 'Test') RETURNING id::text`, text)
	t.Cleanup(func() {
		_, _ = r.catalog.Exec(context.Background(), `UPDATE catalog.discount_codes SET active = false WHERE id = $1::uuid`, codeID)
	})
	s := r.service()
	type who struct{ tok, addr string }
	var shoppers []who
	for i := 0; i < 5; i++ {
		tok, addr := r.shopper(t, "race"+string(rune('a'+i)), map[string]int{ready: 1})
		shoppers = append(shoppers, who{tok, addr})
	}
	errs := make(chan error, len(shoppers))
	for _, sh := range shoppers {
		go func() {
			_, err := s.Pay(ctx, sh.tok, PayRequest{AddressID: sh.addr, Key: "test-key-" + hexRand(8), Total: 135000, Code: text})
			errs <- err
		}()
	}
	took, usedUp := 0, 0
	for range shoppers {
		err := <-errs
		if err == nil {
			took++
		} else if words, ok := IsCodeRefused(err); ok && words == codes.WordsUsedUp {
			usedUp++
		} else {
			t.Errorf("unexpected answer: %v", err)
		}
	}
	if took != 1 || usedUp != 4 {
		t.Fatalf("%d took the code and %d were told it is used up, want 1 and 4", took, usedUp)
	}
}
