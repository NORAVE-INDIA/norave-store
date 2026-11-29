package checkout

import (
	"context"
	"errors"
	"testing"
	"time"
)

// A dispatch email that failed is sent again by the hourly clean up, an hour apart and at most 3 tries in all, so an
// email service that stays down is never hit in a loop; once the order moves on, the old email is not sent again.
func TestDBFailedDispatchEmailIsTriedThreeTimesAtMost(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	email := r.tag + "-mail@example.invalid"
	order := r.q(t, r.storeMg, `INSERT INTO commerce.orders (email, status, subtotal_paise, total_paise, is_test, paid_at, pay_engine, pay_mode,
	    ship_name, ship_phone, ship_line1, ship_city, ship_state_code, ship_pincode, courier, awb, shipped_at, updated_at)
	  VALUES ($1, 'shipped', 149900, 149900, true, now(), 'simulator', 'test', 'Test Shopper', '+919876543210', '1 Test Road',
	    'Test City', '07', '110001', 'Shiprocket', $2, now() - interval '3 hours', now() - interval '3 hours') RETURNING id::text`, email, "T"+hexRand(5))
	if _, err := r.storeMg.Exec(ctx, `INSERT INTO commerce.order_emails (order_id, kind, status, at) VALUES ($1::uuid, 'shipped', 'failed', now() - interval '2 hours')`, order); err != nil {
		t.Fatal(err)
	}
	tries := 0
	m := OrderMail{Store: PGStore{Pool: r.pool}, Send: func(_ context.Context, l Letter) error {
		if l.To == email {
			tries++
		}
		return errors.New("email service down")
	}}
	resend := func(at time.Time) {
		t.Helper()
		if _, err := m.Resend(ctx, at); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Now()
	resend(now)                    // second try
	resend(now)                    // the last try was just now: wait
	resend(now.Add(2 * time.Hour)) // third try
	resend(now.Add(4 * time.Hour)) // three failed: left for a person
	if tries != 2 {
		t.Fatalf("sent again %d times, want 2 (3 tries in all)", tries)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.order_emails WHERE order_id = $1::uuid AND kind = 'shipped' AND status = 'failed'`, order); n != 3 {
		t.Fatalf("failed rows = %d, want 3", n)
	}

	// A failed delivered email on an order that is not delivered (moved back by a person) is not sent.
	if _, err := r.storeMg.Exec(ctx, `INSERT INTO commerce.order_emails (order_id, kind, status, at) VALUES ($1::uuid, 'delivered', 'failed', now() - interval '2 hours')`, order); err != nil {
		t.Fatal(err)
	}
	resend(now.Add(6 * time.Hour))
	if tries != 2 {
		t.Fatalf("the delivered email went to a shipped order")
	}

	// The order changes again (a new address or tracking number): that change gets its own 3 tries.
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET courier = courier WHERE id = $1::uuid`, order); err != nil {
		t.Fatal(err)
	}
	for h := 8; h <= 14; h += 2 {
		resend(now.Add(time.Duration(h) * time.Hour))
	}
	if tries != 5 {
		t.Fatalf("after a new change, sent again %d times in all, want 5 (3 more)", tries)
	}
}
