package parcels

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
)

// Scans saved through the store's own login on the dev database: each once, the step never blanked by a scan that
// says nothing, a number that is no order of ours skipped. The order is a test order and is kept (orders are never
// deleted); its parcel rows are removed afterwards.
func TestDBApply(t *testing.T) {
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("set NORAVE_DB_TESTS=1 to run database tests")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	ctx := context.Background()
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-parcels-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	mg, err := pgx.Connect(ctx, os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = mg.Close(context.Background()) })

	b := make([]byte, 5)
	_, _ = rand.Read(b)
	awb := "TEST" + hex.EncodeToString(b)
	var orderID string
	if err := mg.QueryRow(ctx, `INSERT INTO commerce.orders (email, status, subtotal_paise, total_paise, is_test, paid_at, pay_engine, pay_mode,
	    ship_name, ship_phone, ship_line1, ship_city, ship_state_code, ship_pincode, courier, awb, shipped_at)
	  VALUES ('parcel-test@example.invalid', 'shipped', 149900, 149900, true, now(), 'simulator', 'test', 'Test Shopper', '+919876543210',
	    '1 Test Road', 'Test City', '07', '110001', 'Test courier', $1, now()) RETURNING id::text`, awb).Scan(&orderID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM commerce.parcel_events WHERE order_id = $1::uuid`, `DELETE FROM commerce.parcels WHERE order_id = $1::uuid`} {
			if _, err := mg.Exec(context.Background(), q, orderID); err != nil {
				t.Errorf("clean up: %v", err)
			}
		}
	})

	s := &Service{Pool: pool}
	day := time.Date(2026, 12, 3, 10, 0, 0, 0, ist)
	moving := Tracking{AWB: awb, Status: 18, ExpectedBy: &day, Scans: []Scan{
		{At: day.Add(-26 * time.Hour), Activity: "Picked up", Location: "Chomu_SamodRd_D (Rajasthan)", Status: 42},
		{At: day.Add(-20 * time.Hour), Activity: "Trip Arrived", Location: "Jaipur_Sez_GW (Rajasthan)", Status: 18},
	}}
	for i := 0; i < 2; i++ { // Shiprocket sends the whole history again with every scan
		if ok, err := s.Apply(ctx, moving); err != nil || !ok {
			t.Fatalf("apply %d: %v %v", i, ok, err)
		}
	}
	quiet := Tracking{AWB: awb, Status: 0, Scans: []Scan{{At: day.Add(-19 * time.Hour), Activity: "Added to Bag", Location: "NA"}}}
	if _, err := s.Apply(ctx, quiet); err != nil {
		t.Fatal(err)
	}
	var step string
	var events int
	var expected time.Time
	if err := mg.QueryRow(ctx, `SELECT p.step, p.expected_by, (SELECT count(*) FROM commerce.parcel_events e WHERE e.order_id = p.order_id)
	  FROM commerce.parcels p WHERE p.order_id = $1::uuid`, orderID).Scan(&step, &expected, &events); err != nil {
		t.Fatal(err)
	}
	if step != StepOnTheRoad || events != 3 || !expected.Equal(day) {
		t.Errorf("step %q (want on_the_road, kept through a quiet scan), events %d (want 3, each once), expected %v", step, events, expected)
	}
	var city string
	if err := mg.QueryRow(ctx, `SELECT city FROM commerce.parcel_events WHERE order_id = $1::uuid AND sr_status = 18`, orderID).Scan(&city); err != nil || city != "Jaipur" {
		t.Errorf("the shopper's city is the town only: %q %v", city, err)
	}
	// Delivered stays delivered when an older update arrives late.
	if _, err := s.Apply(ctx, Tracking{AWB: awb, Status: 7, Scans: []Scan{{At: day.Add(time.Hour), Activity: "Delivered", Location: "Pune", Status: 7}}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply(ctx, Tracking{AWB: awb, Status: 18, Scans: []Scan{{At: day.Add(2 * time.Hour), Activity: "Resent in transit", Location: "Delhi", Status: 18}}}); err != nil {
		t.Fatal(err)
	}
	if err := mg.QueryRow(ctx, `SELECT step FROM commerce.parcels WHERE order_id = $1::uuid`, orderID).Scan(&step); err != nil || step != StepDelivered {
		t.Errorf("a late older update must not undo delivered: %q %v", step, err)
	}
	// A late update with an older scan never moves the step back; a corrected tracking number starts over.
	quietly := func(step string) string {
		var got string
		_ = mg.QueryRow(ctx, `SELECT step FROM commerce.parcels WHERE order_id = $1::uuid`, orderID).Scan(&got)
		return got
	}
	if _, err := mg.Exec(ctx, `UPDATE commerce.orders SET awb = $2 WHERE id = $1::uuid`, orderID, awb+"N"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply(ctx, Tracking{AWB: awb + "N", Status: 17, Scans: []Scan{{At: day, Activity: "Out for delivery", Location: "Noida", Status: 17}}}); err != nil {
		t.Fatal(err)
	}
	if got := quietly(""); got != StepOutForDelivery {
		t.Errorf("a corrected number starts over, not delivered: %q", got)
	}
	if _, err := s.Apply(ctx, Tracking{AWB: awb + "N", Status: 18, Scans: []Scan{{At: day.Add(-time.Hour), Activity: "In transit", Location: "Delhi", Status: 18}}}); err != nil {
		t.Fatal(err)
	}
	if got := quietly(""); got != StepOutForDelivery {
		t.Errorf("an older scan arriving late keeps the step: %q", got)
	}
	if ok, err := s.Apply(ctx, Tracking{AWB: "NOT-OURS-" + awb, Status: 7}); ok || err != nil {
		t.Errorf("a number that is no order of ours is skipped quietly: %v %v", ok, err)
	}
}

// TestDBApplyReturnPickup (5b3): Shiprocket's news on a return pickup moves the request, never the order's own
// parcel: picked up is on its way, delivered to us is arrived, a late older scan moves nothing back, and the order
// page hears of it. The test order is kept (orders are never deleted); its request is removed.
func TestDBApplyReturnPickup(t *testing.T) {
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("set NORAVE_DB_TESTS=1 to run database tests")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	ctx := context.Background()
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-parcels-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	mg, err := pgx.Connect(ctx, os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = mg.Close(context.Background()) })

	b := make([]byte, 5)
	_, _ = rand.Read(b)
	awb := "TEST" + hex.EncodeToString(b)
	var orderID, reqID string
	if err := mg.QueryRow(ctx, `INSERT INTO commerce.orders (email, status, subtotal_paise, total_paise, is_test, paid_at, pay_engine, pay_mode,
	    ship_name, ship_phone, ship_line1, ship_city, ship_state_code, ship_pincode, courier, awb, shipped_at, delivered_at)
	  VALUES ('parcel-test@example.invalid', 'delivered', 149900, 149900, true, now(), 'simulator', 'test', 'Test Shopper', '+919876543210',
	    '1 Test Road', 'Test City', '07', '110001', 'Test courier', $1, now(), now()) RETURNING id::text`, awb+"F").Scan(&orderID); err != nil {
		t.Fatal(err)
	}
	if err := mg.QueryRow(ctx, `INSERT INTO commerce.return_requests (order_id, state, pickup_courier, pickup_awb, pickup_booked_at)
	  VALUES ($1::uuid, 'pickup_booked', 'Delhivery', $2, now()) RETURNING id::text`, orderID, awb).Scan(&reqID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := mg.Exec(context.Background(), `DELETE FROM commerce.return_requests WHERE id = $1::uuid`, reqID); err != nil {
			t.Errorf("clean up: %v", err)
		}
	})

	var told []string
	s := &Service{Pool: pool, Changed: func(_ context.Context, id string) { told = append(told, id) }}
	read := func() (state, step string) {
		if err := mg.QueryRow(ctx, `SELECT state, pickup_step FROM commerce.return_requests WHERE id = $1::uuid`, reqID).Scan(&state, &step); err != nil {
			t.Fatal(err)
		}
		return state, step
	}
	day := time.Date(2026, 12, 10, 10, 0, 0, 0, ist)
	if ok, err := s.Apply(ctx, Tracking{AWB: strings.ToLower(awb), Status: 19, Scans: []Scan{{At: day, Activity: "Out for pickup", Status: 19}}}); err != nil || !ok {
		t.Fatalf("out for pickup: %v %v", ok, err)
	}
	if state, _ := read(); state != "pickup_booked" {
		t.Errorf("out for pickup is not picked up yet: %q", state)
	}
	if _, err := s.Apply(ctx, Tracking{AWB: awb, Status: 42, Scans: []Scan{{At: day.Add(time.Hour), Activity: "Picked up", Status: 42}}}); err != nil {
		t.Fatal(err)
	}
	if state, step := read(); state != "on_its_way" || step != StepLeftUs {
		t.Errorf("picked up: %q %q", state, step)
	}
	if _, err := s.Apply(ctx, Tracking{AWB: awb, Status: 7, Scans: []Scan{{At: day.Add(30 * time.Hour), Activity: "Delivered", Status: 7}}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply(ctx, Tracking{AWB: awb, Status: 18, Scans: []Scan{{At: day.Add(5 * time.Hour), Activity: "In transit", Status: 18}}}); err != nil {
		t.Fatal(err)
	}
	if state, step := read(); state != "arrived" || step != StepDelivered {
		t.Errorf("delivered to us, then a late older scan: %q %q", state, step)
	}
	var parcels int
	if err := mg.QueryRow(ctx, `SELECT count(*) FROM commerce.parcels WHERE order_id = $1::uuid`, orderID).Scan(&parcels); err != nil || parcels != 0 {
		t.Errorf("the order's own parcel is untouched: %d %v", parcels, err)
	}
	if len(told) != 4 || told[0] != orderID {
		t.Errorf("the order page hears of every news: %v", told)
	}
}
