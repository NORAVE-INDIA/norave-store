package checkout

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

func TestPhoneOf(t *testing.T) {
	cases := map[string]string{
		"98765 43210": "+919876543210", "+91 98765-43210": "+919876543210", "09876543210": "+919876543210",
		"919876543210": "+919876543210", "12345 67890": "", "98765": "", "98765a3210": "",
	}
	for in, want := range cases {
		got, ok := phoneOf(in)
		if got != want || ok != (want != "") {
			t.Errorf("phoneOf(%q) = %q, %v; want %q", in, got, ok, want)
		}
	}
}

func TestAddressClean(t *testing.T) {
	good := AddressInput{FullName: "  Asha   Rao ", Phone: "98765 43210", Line1: "12 Hill Road", City: "Pune",
		StateCode: "27", Pincode: "411001", GSTIN: "27abcde1234f1z5"}
	a, err := good.clean()
	if err != nil {
		t.Fatalf("clean: %v", err)
	}
	if a.FullName != "Asha Rao" || a.Phone != "+919876543210" || a.GSTIN != "27ABCDE1234F1Z5" {
		t.Fatalf("cleaned wrong: %+v", a)
	}

	tests := []struct {
		name  string
		edit  func(*AddressInput)
		field string
	}{
		{"no name", func(i *AddressInput) { i.FullName = " " }, "full_name"},
		{"not English letters", func(i *AddressInput) { i.City = "पुणे" }, "city"},
		{"bad pin code", func(i *AddressInput) { i.Pincode = "011001" }, "pincode"},
		{"unknown state", func(i *AddressInput) { i.StateCode = "99" }, "state_code"},
		{"GSTIN of another state", func(i *AddressInput) { i.GSTIN = "07ABCDE1234F1Z5" }, "gstin"},
		{"short GSTIN", func(i *AddressInput) { i.GSTIN = "27ABC" }, "gstin"},
		{"bad phone", func(i *AddressInput) { i.Phone = "555" }, "phone"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			in := good
			tt.edit(&in)
			_, err := in.clean()
			var fe FieldsError
			if !errors.As(err, &fe) || fe.Fields[tt.field] == "" {
				t.Fatalf("want a mistake on %s, got %v", tt.field, err)
			}
		})
	}

	bad := good
	bad.ID = "not-a-uuid"
	if _, err := bad.clean(); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("a made up id must be refused, got %v", err)
	}
}

func TestLinePromise(t *testing.T) {
	day := pgtype.Date{Time: time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC), Valid: true}
	if got := linePromise(0, day); got != "Leaves us by 12 Dec 2026" {
		t.Fatalf("got %q", got)
	}
	if got := linePromise(1, day); got != "Batch 01, leaves us by 12 Dec 2026" {
		t.Fatalf("got %q", got)
	}
	for status, want := range map[string]bool{"pending_payment": true, "paid": true, "packed": true, "shipped": false, "delivered": false,
		"returned": false, "refunded": false, "cancelled": false} {
		if stillToLeave(status) != want {
			t.Errorf("stillToLeave(%q) = %v, want %v", status, !want, want)
		}
	}
	if got := linePromise(0, pgtype.Date{}); got != "Leaves us once the batch is made" {
		t.Fatalf("got %q", got)
	}
}

func TestRupees(t *testing.T) {
	for paise, want := range map[int64]string{49900: "₹499", 249900: "₹2,499", 12345678: "₹1,23,456.78", 100000000: "₹10,00,000"} {
		if got := rupees(paise); got != want {
			t.Errorf("rupees(%d) = %q, want %q", paise, got, want)
		}
	}
}

func TestOrderLetter(t *testing.T) {
	o := OrderPage{OrderLine: OrderLine{Number: "NRV-1001", Total: 299900}, Lines: []OrderPiece{
		{Name: "Felt <Hat>", Size: "M", Quantity: 1, Total: 299900, Preorder: true, BatchNo: 1, Pieces: []int{7}, Promise: "Batch 01, leaves us by 12 Dec 2026"},
	}}
	l := orderLetter("a@b.test", o, MailPaid, "https://norave.in/")
	if l.Subject != "Order NRV-1001 confirmed" || !strings.Contains(l.Text, "Piece 07 of Batch 01") || !strings.Contains(l.Text, "https://norave.in/orders/NRV-1001") {
		t.Fatalf("paid letter wrong:\n%s", l.Text)
	}
	if strings.Contains(l.HTML, "<Hat>") || !strings.Contains(l.HTML, "Felt &lt;Hat&gt;") {
		t.Fatal("product names must be escaped in the HTML")
	}
	if strings.Contains(l.Text, "—") || strings.Contains(l.HTML, "—") {
		t.Fatal("no em dashes in emails")
	}
	if !strings.HasPrefix(l.Text, "◆\nNORAVÉ\n\n") || !strings.Contains(l.HTML, "&#9670;") || strings.Count(l.HTML, "NORAVÉ") != 2 {
		t.Fatal("the email must open with the diamond and the NORAVÉ wordmark, and sign off as NORAVÉ")
	}
	if got := orderLetter("a@b.test", o, MailUnfilled, "").Subject; got != "Your order NRV-1001 could not be filled" {
		t.Fatalf("unfilled subject %q", got)
	}
}

// The emails Mission Control's pack and dispatch ask for (S10a1-1).
func TestFulfilmentLetters(t *testing.T) {
	day := time.Date(2026, 11, 21, 20, 0, 0, 0, time.UTC) // 22 Nov 1:30 AM IST
	o := OrderPage{OrderLine: OrderLine{Number: "NRV-1001", Total: 149900, Tracking: "AWB123456", DeliveredAt: &day},
		Lines: []OrderPiece{{Name: "Classic Leather Belt", Size: "M", Quantity: 1, Total: 149900}}}
	// Every shopper link leads to NORAVÉ's own order page, never a courier's site (TRACKING-PAGE-PLAN.md).
	for _, k := range []string{MailShipped, MailTracking} {
		l := orderLetter("a@b.test", o, k, "https://norave.in")
		if !strings.Contains(l.Text, "Tracking number: AWB123456") || !strings.Contains(l.Text, "Track your order: https://norave.in/orders/NRV-1001") ||
			!strings.Contains(l.HTML, `href="https://norave.in/orders/NRV-1001"`) {
			t.Fatalf("%s letter wrong:\n%s\n%s", k, l.Text, l.HTML)
		}
	}
	keyed := o
	keyed.TrackKey = "k3yk3yk3yk3yk3yk3yk3yk3yk3yk3yk3"
	if l := orderLetter("a@b.test", keyed, MailShipped, "https://norave.in"); !strings.Contains(l.HTML, `href="https://norave.in/track/NRV-1001?k=k3yk3yk3yk3yk3yk3yk3yk3yk3yk3yk3"`) {
		t.Fatalf("with a tracking key the button opens our tracking page:\n%s", l.HTML)
	}
	if l := orderLetter("a@b.test", o, MailShipped, "https://norave.in"); l.Subject != "Your order NRV-1001 is on its way" {
		t.Fatalf("shipped subject %q", l.Subject)
	}
	// What the store tells a shopper about an order never names the courier or links to its site.
	raw, _ := json.Marshal(o)
	if strings.Contains(string(raw), "courier") || strings.Contains(string(raw), "tracking_url") {
		t.Fatalf("a shopper's order carries the courier: %s", raw)
	}
	moved := o
	moved.Address = &ShipTo{Name: "Test Shopper", Line1: "12 New Road", City: "Noida", State: "Uttar Pradesh", Pincode: "201301"}
	if l := orderLetter("a@b.test", moved, MailAddress, ""); l.Subject != "New delivery address for order NRV-1001" ||
		!strings.Contains(l.Text, "delivered to Test Shopper, 12 New Road, Noida, Uttar Pradesh 201301.") || !strings.Contains(l.HTML, "12 New Road") {
		t.Fatalf("address letter wrong:\n%s", l.Text)
	}
	if l := orderLetter("a@b.test", o, MailNewDate, ""); l.Subject != "A new dispatch date for order NRV-1001" ||
		!strings.Contains(l.Text, "refund you in full") || !strings.Contains(l.HTML, "running late") {
		t.Fatalf("new date letter wrong:\n%s", l.Text)
	}
	if l := orderLetter("a@b.test", o, MailDelivered, ""); l.Subject != "Your order NRV-1001 is delivered" || !strings.Contains(l.Text, "arrived on 22 Nov 2026") {
		t.Fatalf("delivered letter wrong (the day is in IST):\n%s", l.Text)
	}
	for event, want := range map[string]string{"order.shipped": MailShipped, "order.delivered": MailDelivered, "order.tracking": MailTracking, "order.address": MailAddress, "order.new_date": MailNewDate, "product.changed": ""} {
		if got := MailKindOf(event); got != want {
			t.Errorf("MailKindOf(%q) = %q, want %q", event, got, want)
		}
	}
}

func TestStateCodeOf(t *testing.T) {
	for name, want := range map[string]string{"Andaman & Nicobar Islands": "35", "Daman and Diu": "26", "delhi": "07", "Atlantis": ""} {
		if got := StateCodeOf(name); got != want {
			t.Errorf("StateCodeOf(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestInvoiceFileName(t *testing.T) {
	if got := (InvoiceFile{Number: "NRV/26-27/00012"}).FileName(); got != "Invoice-NRV-26-27-00012.pdf" {
		t.Fatalf("file name %q", got)
	}
}
