package checkout

import (
	"errors"
	"testing"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
)

func TestPlanOf(t *testing.T) {
	now := time.Date(2026, 11, 19, 18, 0, 0, 0, time.UTC) // Thursday 11:30 PM IST
	by := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	photo := &catalog.Image{Alt: "Belt on boards", Width: 4, Height: 5}
	ready := BagLine{VariantID: "v1", Slug: "classic-belt", Image: photo, Name: "Belt", Quantity: 2, SellState: "ready", PricePaise: 149900, Available: 5}
	pre := BagLine{VariantID: "v2", Name: "Boot", Quantity: 1, SellState: "preorder", PricePaise: 299900, BatchID: "b1", BatchNo: 1, DispatchBy: &by, BatchLeft: 3}

	p, err := PlanOf([]BagLine{ready, pre, {VariantID: "v3", SellState: "notify", Quantity: 1, PricePaise: 100}}, DefaultWindow, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(p.Lines) != 2 || p.LeftOut != 1 || p.TotalPaise != 2*149900+299900 || p.SubtotalPaise != p.TotalPaise {
		t.Fatalf("plan %+v", p)
	}
	if p.Lines[0].Promise != "Leaves us in 2 to 4 working days" || p.Lines[0].Preorder ||
		p.Lines[0].DispatchBy == nil || p.Lines[0].DispatchBy.Format(time.DateOnly) != "2026-11-24" {
		t.Errorf("ready line %+v", p.Lines[0])
	}
	if p.Lines[1].Promise != "Batch 01, leaves us by 12 Dec 2026" || !p.Lines[1].Preorder || p.Lines[1].BatchID != "b1" {
		t.Errorf("pre-order line %+v", p.Lines[1])
	}
	// Checkout shows each piece with its picture and a link to it; a piece without a picture has none.
	if p.Lines[0].Slug != "classic-belt" || p.Lines[0].Image != photo || p.Lines[1].Image != nil {
		t.Errorf("picture and link not carried: %+v", p.Lines)
	}

	more := ready
	more.Quantity = 6
	if _, err := PlanOf([]BagLine{more}, DefaultWindow, now); !errors.Is(err, ErrBagChanged) {
		t.Errorf("more than is left: %v", err)
	}
	full := pre
	full.Quantity = 4
	if _, err := PlanOf([]BagLine{full}, DefaultWindow, now); !errors.Is(err, ErrBagChanged) {
		t.Errorf("more than the batch has free: %v", err)
	}
	soldOut := ready
	soldOut.Available = 0
	closed := pre
	closed.SellState = "batch_closed"
	if _, err := PlanOf([]BagLine{soldOut, closed}, DefaultWindow, now); !errors.Is(err, ErrEmptyBag) {
		t.Errorf("nothing buyable: %v", err)
	}
	if _, err := PlanOf(nil, DefaultWindow, now); !errors.Is(err, ErrEmptyBag) {
		t.Errorf("empty bag: %v", err)
	}
	noDate := pre
	noDate.DispatchBy, noDate.BatchNo = nil, 12
	if p, _ := PlanOf([]BagLine{noDate}, DefaultWindow, now); p.Lines[0].Promise != "Batch 12, leaves us once the batch is made" {
		t.Errorf("no date: %q", p.Lines[0].Promise)
	}
}

func TestDeliveryWindow(t *testing.T) {
	for _, tt := range []struct {
		w    DeliveryWindow
		want string
	}{{DeliveryWindow{Min: 2, Max: 4}, "Leaves us in 2 to 4 working days"}, {DeliveryWindow{Min: 3, Max: 3}, "Leaves us in 3 working days"}, {DeliveryWindow{Min: 1, Max: 1}, "Leaves us in 1 working day"}} {
		if got := tt.w.Promise(); got != tt.want {
			t.Errorf("%v: %q, want %q", tt.w, got, tt.want)
		}
	}
	at := func(s string) time.Time { v, _ := time.Parse(time.RFC3339, s); return v }
	for _, tt := range []struct {
		now  string
		max  int
		want string
	}{
		{"2026-11-19T12:00:00+05:30", 4, "2026-11-24"}, // Thursday: Fri, Sat, (Sun), Mon, Tue
		{"2026-11-21T12:00:00+05:30", 1, "2026-11-23"}, // Saturday: Sunday is skipped
		{"2026-11-19T19:00:00Z", 1, "2026-11-21"},      // already Friday 12:30 AM in IST
		{"2026-11-22T12:00:00+05:30", 2, "2026-11-24"}, // bought on a Sunday
	} {
		if got := (DeliveryWindow{Min: 1, Max: tt.max}).LeaveBy(at(tt.now)).Format(time.DateOnly); got != tt.want {
			t.Errorf("%s + %d: %s, want %s", tt.now, tt.max, got, tt.want)
		}
	}
}

// A piece bought on a Thursday afternoon with the 2 to 4 day window arrives 5 to 11 working days on, Sundays skipped,
// the same count Google Merchant Center was given.
func TestArrival(t *testing.T) {
	now, _ := time.Parse(time.RFC3339, "2026-11-19T12:00:00+05:30")
	from, by := DeliveryWindow{Min: 2, Max: 4}.Arrival(now)
	if got := from.Format(time.DateOnly) + " " + by.Format(time.DateOnly); got != "2026-11-25 2026-12-02" {
		t.Fatalf("arrival %s", got)
	}
}

// The courier days saved in Mission Control (19f3) move the dates; none saved, or odd ones, read as 3 to 7.
func TestArrivalCourierDays(t *testing.T) {
	now, _ := time.Parse(time.RFC3339, "2026-11-19T12:00:00+05:30")
	from, by := DeliveryWindow{Min: 2, Max: 4, CourierMin: 1, CourierMax: 2}.Arrival(now)
	if got := from.Format(time.DateOnly) + " " + by.Format(time.DateOnly); got != "2026-11-23 2026-11-26" {
		t.Fatalf("1 to 2 courier days: %s", got)
	}
	for _, odd := range []DeliveryWindow{{Min: 2, Max: 4}, {Min: 2, Max: 4, CourierMin: 5, CourierMax: 2}} {
		f, b := odd.Arrival(now)
		if got := f.Format(time.DateOnly) + " " + b.Format(time.DateOnly); got != "2026-11-25 2026-12-02" {
			t.Errorf("%+v: %s, want the 3 to 7 default", odd, got)
		}
		if lo, hi := odd.Courier(); lo != 3 || hi != 7 {
			t.Errorf("%+v: courier %d to %d, want 3 to 7", odd, lo, hi)
		}
	}
	if lo, hi := (DeliveryWindow{CourierMin: 1, CourierMax: 2}).Courier(); lo != 1 || hi != 2 {
		t.Errorf("saved courier days: %d to %d", lo, hi)
	}
}
