package checkout

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// dropTestCode removes a test's code from Mission Control's table once the test is done, so the Discounts screen is
// never left full of them; orders keep their own copy of the code's text.
func dropTestCode(r *dbRig, id string) {
	_, _ = r.catalog.Exec(context.Background(), `DELETE FROM catalog.discount_codes WHERE id = $1::uuid`, id)
}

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
		dropTestCode(r, codeID)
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
	// Your orders carries the code and its saving on the paid order, so Your account can list the codes used (7e3).
	book := &Book{Service: s, Records: PGStore{Pool: r.pool}}
	list, err := book.Orders(ctx, tokA)
	found := false
	for _, o := range list {
		if o.Number == w2.OrderNumber {
			found = o.Code == text && o.Discount == 14900
		}
	}
	if err != nil || !found {
		t.Fatalf("your orders do not show the code on %s: %+v %v", w2.OrderNumber, list, err)
	}
	// The first try is then paid too, late: the code's one use is taken, so that money goes back.
	if d, err := s.Simulate(ctx, tokA, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil || d.Paid || !d.Refunded {
		t.Fatalf("a late payment on a used code = %+v %v, want refunded", d, err)
	}
	if st := r.q(t, r.storeMg, `SELECT status FROM commerce.orders WHERE number = $1`, w.OrderNumber); st != "cancelled" {
		t.Errorf("the late order is %s, want cancelled for its refund", st)
	}

	// The code allowed one use, and it is taken: another shopper's checkout says so with the full price (7b2), and
	// a Pay sent with the code anyway (a page left open from before) is refused, in words.
	sumB, err := s.Start(ctx, tokB, "", text)
	if err != nil || sumB.Plan.DiscountPaise != 0 || sumB.Plan.TotalPaise != 149900 || sumB.Plan.CodeProblem != codes.WordsUsedUp {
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
		dropTestCode(r, codeID)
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

// TestDBKeptCodeDayCap: a code read from the browser (typed or from its cookie) counts towards the network's 30
// wrong tries a day; once used, not even a real code is read until tomorrow. Off unless NORAVE_DB_TESTS=1.
func TestDBKeptCodeDayCap(t *testing.T) {
	r := newDBRig(t)
	network := "test-net-" + hexRand(6)
	t.Cleanup(func() {
		_, _ = r.storeMg.Exec(context.Background(), `DELETE FROM commerce.code_tries WHERE network = $1`, network)
	})
	text := "TEST-" + strings.ToUpper(hexRand(4))
	codeID := r.q(t, r.catalog, `INSERT INTO catalog.discount_codes (code, kind, value, created_by_name, updated_by_name)
		VALUES ($1, 'percent', 1000, 'Test', 'Test') RETURNING id::text`, text)
	t.Cleanup(func() {
		dropTestCode(r, codeID)
	})
	if _, err := r.storeMg.Exec(context.Background(), `INSERT INTO commerce.code_tries (network) SELECT $1 FROM generate_series(1, 28)`, network); err != nil {
		t.Fatal(err)
	}
	st := PGStore{Pool: r.pool}
	ctx := codes.WithNetwork(context.Background(), network)
	if _, found, err := st.FindCode(ctx, text); err != nil || !found {
		t.Fatalf("a real code under the cap: %v %v", found, err)
	}
	for i := 0; i < 2; i++ { // the 29th and 30th wrong tries are still read
		if _, found, err := st.FindCode(ctx, "TEST-NOPE"); err != nil || found {
			t.Fatalf("wrong try %d: %v %v", i, found, err)
		}
	}
	if _, _, err := st.FindCode(ctx, text); !errors.Is(err, codes.ErrTooManyTries) {
		t.Fatalf("after 30 wrong tries a real code was read: %v", err)
	}
	// Another network, or a read with no network (jobs), is not held back.
	if _, found, err := st.FindCode(context.Background(), text); err != nil || !found {
		t.Fatalf("without a network: %v %v", found, err)
	}
	if n := r.num(t, `SELECT count(*) FROM commerce.code_tries WHERE network = $1`, network); n != 30 {
		t.Errorf("tries kept %d, want 30", n)
	}

	// A burst of 40 wrong tries at the same moment from a fresh network: exactly 30 are read, never more.
	burst := "test-net-" + hexRand(6)
	t.Cleanup(func() {
		_, _ = r.storeMg.Exec(context.Background(), `DELETE FROM commerce.code_tries WHERE network = $1`, burst)
	})
	bctx := codes.WithNetwork(context.Background(), burst)
	read := make(chan bool, 40)
	for i := 0; i < 40; i++ {
		go func() {
			_, _, err := st.FindCode(bctx, "TEST-NOPE")
			read <- err == nil
		}()
	}
	n := 0
	for i := 0; i < 40; i++ {
		if <-read {
			n++
		}
	}
	if n != codes.DailyTries || r.num(t, `SELECT count(*) FROM commerce.code_tries WHERE network = $1`, burst) != codes.DailyTries {
		t.Errorf("a burst of 40 read %d codes, want %d", n, codes.DailyTries)
	}
}

// TestDBCodeKeptForOneShopper (Phase 7, 9 Dec 2026): a code Mission Control keeps for one shopper comes off at their
// checkout and is refused for anyone else, in words, before Pay and at Pay. Off unless NORAVE_DB_TESTS=1.
func TestDBCodeKeptForOneShopper(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	ready, _ := r.product(t, "ready", 5, 0)
	s := r.service()
	tokA, addrA := r.shopper(t, "a", map[string]int{ready: 1})
	tokB, addrB := r.shopper(t, "b", map[string]int{ready: 1})
	forA := r.q(t, r.storeMg, `SELECT id::text FROM commerce.customers WHERE email = $1`, r.tag+"-a@account.invalid")
	text := "TEST-" + strings.ToUpper(hexRand(4))
	codeID := r.q(t, r.catalog, `INSERT INTO catalog.discount_codes (code, kind, value, for_customer_id, created_by_name, updated_by_name)
		VALUES ($1, 'percent', 1000, $2::uuid, 'Test', 'Test') RETURNING id::text`, text, forA)
	t.Cleanup(func() {
		dropTestCode(r, codeID)
	})
	if sum, err := s.Start(ctx, tokA, "", text); err != nil || sum.Plan.Code != text || sum.Plan.DiscountPaise != 14900 {
		t.Fatalf("the shopper it is kept for: %+v %v", sum.Plan, err)
	}
	sum, err := s.Start(ctx, tokB, "", text)
	if err != nil || sum.Plan.Code != "" || sum.Plan.CodeProblem != codes.WordsNotYours {
		t.Fatalf("another shopper before Pay: %+v %v", sum.Plan, err)
	}
	_, err = s.Pay(ctx, tokB, PayRequest{AddressID: addrB, Key: "test-key-" + hexRand(8), Total: 135000, Code: text})
	if words, refused := IsCodeRefused(err); !refused || words != codes.WordsNotYours {
		t.Fatalf("another shopper at Pay: %v", err)
	}
	// Your codes lists it for its shopper until their one use is paid, then no more (it would only be refused).
	kept := func() int {
		rows, err := dbq.New(r.pool).CodesKeptFor(ctx, uid(forA))
		if err != nil {
			t.Fatal(err)
		}
		return len(rows)
	}
	if n := kept(); n != 1 {
		t.Fatalf("kept for the shopper before use = %d", n)
	}
	w, err := s.Pay(ctx, tokA, PayRequest{AddressID: addrA, Key: "test-key-" + hexRand(8), Total: 135000, Code: text})
	if err != nil {
		t.Fatalf("the shopper pays with it: %v", err)
	}
	if d, err := s.Simulate(ctx, tokA, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil || !d.Paid {
		t.Fatalf("paid %+v %v", d, err)
	}
	if n := kept(); n != 0 {
		t.Errorf("a used up code still listed: %d", n)
	}
}

// TestDBCodesShownInTheBag (G2, 27 Dec 2026): a code for new shoppers is read for a guest and a shopper who has not
// ordered, and goes once they have; one that is off, ended, used up or not shown is never read.
func TestDBCodesShownInTheBag(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	q := dbq.New(r.pool)
	ready, _ := r.product(t, "ready", 5, 0)
	run := strings.ToUpper(hexRand(4))
	add := func(name, cols, vals string) string {
		text := "TEST-" + name + run
		id := r.q(t, r.catalog, `INSERT INTO catalog.discount_codes (code, kind, value, max_per_person, created_by_name, updated_by_name`+cols+`)
			VALUES ($1, 'percent', 1000, 1, 'Test', 'Test'`+vals+`) RETURNING id::text`, text)
		t.Cleanup(func() { dropTestCode(r, id) })
		return text
	}
	first := add("NEW", ", offered, first_order_only", ", true, true")
	all := add("ALL", ", offered", ", true")
	add("HID", "", "")
	add("OFF", ", offered, active", ", true, false")
	add("END", ", offered, starts_at, ends_at", ", true, now() - interval '2 days', now() - interval '1 day'")
	shown := func(who string) map[string]bool {
		t.Helper()
		list, err := codes.Offered(ctx, q, nuid(who))
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]bool{}
		for _, c := range list {
			if strings.HasSuffix(c.Text, run) {
				out[c.Text] = true
			}
		}
		return out
	}
	tok, addr := r.shopper(t, "o", map[string]int{ready: 1})
	who := r.q(t, r.storeMg, `SELECT customer_id::text FROM commerce.addresses WHERE id = $1::uuid`, addr)
	for _, w := range []string{"", who} {
		if got := shown(w); len(got) != 2 || !got[first] || !got[all] {
			t.Fatalf("shown to %q = %v, want the two that can be used", w, got)
		}
	}
	s := r.service()
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: 135000, Code: first})
	if err != nil {
		t.Fatal(err)
	}
	if d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil || !d.Paid {
		t.Fatalf("paid %+v %v", d, err)
	}
	if got := shown(who); len(got) != 1 || !got[all] {
		t.Errorf("after an order = %v, want only the code for everyone", got)
	}
	c, _, err := codes.Find(ctx, q, first)
	if err != nil {
		t.Fatal(err)
	}
	if why, err := codes.UseRefused(ctx, q, c, codes.Use{Customer: nuid(who), FirstOrder: true}); err != nil || why != codes.WordsYoursUsed {
		t.Errorf("the used code = %q %v", why, err)
	}
}
