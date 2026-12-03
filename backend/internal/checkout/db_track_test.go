package checkout

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
)

// The emailed tracking link (tracking step T3): one random key per order, made once; with it the order opens without
// signing in and without its address, carrying the parcel's steps in our words; a wrong key opens nothing.
func TestDBTrackingLink(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	r.shopper(t, "trk", nil)
	customer := r.q(t, r.storeMg, `SELECT id::text FROM commerce.customers WHERE email = $1`, r.tag+"-trk@account.invalid")
	var id, number string
	row := r.q(t, r.storeMg, `INSERT INTO commerce.orders (customer_id, email, status, subtotal_paise, total_paise, is_test, paid_at, pay_engine, pay_mode,
	    ship_name, ship_phone, ship_line1, ship_city, ship_state_code, ship_pincode, courier, awb, shipped_at)
	  VALUES ($1::uuid, $2, 'shipped', 149900, 149900, true, now(), 'simulator', 'test', 'Test Shopper', '+919876543210', '1 Test Road',
	    'Test City', '07', '110001', 'Test courier', 'TRK' || substr(md5(random()::text), 1, 10), now())
	  RETURNING id::text || ' ' || number`, customer, r.tag+"-trk@account.invalid")
	_, _ = fmt.Sscan(row, &id, &number)
	for _, q := range []string{
		`INSERT INTO commerce.parcels (order_id, awb, step, expected_by) SELECT id, awb, 'on_the_road', now() + interval '2 days' FROM commerce.orders WHERE id = $1::uuid`,
		`INSERT INTO commerce.parcel_events (order_id, awb, at, step, city, activity, sr_status) SELECT $1::uuid, o.awb, t.at, t.step, t.city, t.act, t.sr
		   FROM commerce.orders o, (VALUES (now() - interval '1 day', 'left_us', 'Jaipur', 'Picked up', 42),
		     (now() - interval '2 hours', 'on_the_road', 'Delhi', 'Bag Received at Facility', 18),
		     (now() - interval '1 hour', '', '', 'System weight captured', NULL::int),
		     (now() - interval '3 days', 'delivered', 'Pune', 'Earlier delivered scan', 7)) AS t(at, step, city, act, sr)
		   WHERE o.id = $1::uuid`,
		`INSERT INTO commerce.parcel_events (order_id, awb, at, step, city, activity) VALUES ($1::uuid, 'OLDNUMBER', now() - interval '4 days', 'delivered', 'Pune', 'Old parcel')`,
	} {
		if _, err := r.storeMg.Exec(ctx, q, id); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM commerce.parcel_events WHERE order_id = $1::uuid`, `DELETE FROM commerce.parcels WHERE order_id = $1::uuid`,
			`DELETE FROM commerce.track_links WHERE order_id = $1::uuid`} {
			_, _ = r.storeMg.Exec(context.Background(), q, id)
		}
	})

	store := PGStore{Pool: r.pool}
	key, err := store.TrackKey(ctx, id)
	if err != nil || len(key) < 32 {
		t.Fatalf("tracking key %q %v", key, err)
	}
	if again, _ := store.TrackKey(ctx, id); again != key {
		t.Fatalf("one key per order: %q then %q", key, again)
	}
	book := &Book{Records: store}
	page, err := book.TrackByLink(ctx, number, key)
	if err != nil || page.Number != number || page.Address != nil || page.Parcel == nil || page.Parcel.Step != "on_the_road" || page.Parcel.ExpectedBy == nil {
		t.Fatalf("the link opens the order without its address: %+v %v", page, err)
	}
	if len(page.Parcel.Events) != 3 || page.Parcel.Events[0].City != "Delhi" || page.Parcel.Events[1].Step != "left_us" {
		t.Errorf("steps newest first, scans without a step and of an old number left out: %+v", page.Parcel.Events)
	}
	wrong := "A" + key[1:]
	if key[0] == 'A' {
		wrong = "B" + key[1:]
	}
	if _, err := book.TrackByLink(ctx, number, wrong); !errors.Is(err, ErrNotFound) {
		t.Errorf("a wrong key opens nothing: %v", err)
	}
	if _, err := book.TrackByLink(ctx, number, "short"); !errors.Is(err, ErrNotFound) {
		t.Errorf("a malformed key opens nothing: %v", err)
	}
	// Live updates on the link's page (Phase 1): the right key joins its order's room, any other key joins none.
	if room, err := book.LiveRoomByLink(ctx, strings.ToLower(number), key); err != nil || room.Room != "order-"+id {
		t.Errorf("the link's room %+v %v", room, err)
	}
	if _, err := book.LiveRoomByLink(ctx, number, wrong); !errors.Is(err, ErrNotFound) {
		t.Errorf("a wrong key joins no room: %v", err)
	}
}
