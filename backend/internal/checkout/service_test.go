package checkout

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
)

const (
	alice   = "11111111-1111-4111-8111-111111111111"
	bob     = "22222222-2222-4222-8222-222222222222"
	addrID  = "33333333-3333-4333-8333-333333333333"
	orderID = "44444444-4444-4444-8444-444444444444"
	payKey  = "pay-key-0123456789abcdef"
)

// fakeStore keeps one shopper's world in memory.
type fakeStore struct {
	codes       map[string]codes.Code // active redeem codes by text
	codeRefused string                // what CodeAllowed says, "" when the shopper may use the code
	hadRefund   bool                  // the order had a refund before (one that failed), so a new one is not its first
	bag         []BagLine
	orders      map[string]OrderRef // by key
	payments    map[string]*fakePay // by provider order id
	refunds     map[string]RefundRow
	cancelled   []string
	events      map[string]bool
	paidSay     PaidResult
	stale       []string
	holds       []OpenHold
	// keep lists checkouts CancelUnpaid cannot let go (money arriving for them).
	keep map[string]bool
	// gone lists checkouts another request let go a moment ago: CancelUnpaid finds them no longer open.
	gone  map[string]bool
	moved []string
	stuck []Stuck
	steps []string // "name order" of each checkout step written
}

type fakePay struct {
	order  OrderRef
	owner  string
	engine string
	mode   string
	status string
}

func newFake() *fakeStore {
	return &fakeStore{
		bag:      []BagLine{{VariantID: "v1", Name: "Belt", Quantity: 1, SellState: "ready", PricePaise: 149900, Available: 3}},
		orders:   map[string]OrderRef{},
		payments: map[string]*fakePay{},
		refunds:  map[string]RefundRow{},
		events:   map[string]bool{},
	}
}

func (f *fakeStore) Shopper(_ context.Context, h []byte) (Shopper, error) {
	switch string(h) {
	case "alice":
		return Shopper{CustomerID: alice, Email: "a@example.invalid", Name: "Alice"}, nil
	case "bob":
		return Shopper{CustomerID: bob, Email: "b@example.invalid", Name: "Bob"}, nil
	case "nameless":
		return Shopper{CustomerID: bob, Email: "n@example.invalid", Name: " - "}, nil
	}
	return Shopper{}, ErrSignedOut
}
func (f *fakeStore) Addresses(_ context.Context, h []byte) ([]Address, error) {
	if string(h) != "alice" {
		return nil, nil
	}
	return []Address{{ID: addrID, FullName: "Alice", Phone: "+919876543210", Line1: "1 Road", City: "Town", StateCode: "07", Pincode: "110001"}}, nil
}
func (f *fakeStore) MarkAddressUsed(context.Context, []byte, string) error { return nil }
func (f *fakeStore) BagLines(context.Context, string) ([]BagLine, error)   { return f.bag, nil }
func (f *fakeStore) FindCode(_ context.Context, text string) (codes.Code, bool, error) {
	c, ok := f.codes[text]
	return c, ok, nil
}
func (f *fakeStore) CodeAllowed(_ context.Context, c codes.Code, _ string) error {
	if f.codeRefused != "" {
		return CodeRefused{Words: f.codeRefused}
	}
	return nil
}
func (f *fakeStore) DeliveryWindow(context.Context) (DeliveryWindow, error) {
	return DefaultWindow, nil
}
func (f *fakeStore) OrderByKey(_ context.Context, _ string, key string) (OrderRef, bool, error) {
	o, ok := f.orders[key]
	return o, ok, nil
}
func (f *fakeStore) CreateOrder(_ context.Context, o NewOrder) (OrderRef, error) {
	ref := OrderRef{ID: orderID, Number: "NRV-1001", Status: "pending_payment", Total: o.Plan.TotalPaise,
		HoldUntil: o.HoldUntil, Engine: o.Engine.Name, Mode: o.Engine.Mode, ShipTo: shipToKey(o.Address, o.Gift, o.GiftNote)}
	f.orders[o.Key] = ref
	return ref, nil
}
func (f *fakeStore) CancelUnpaid(_ context.Context, id, _ string) (bool, error) {
	if f.keep[id] {
		return false, nil
	}
	if f.gone[id] {
		f.moved = append(f.moved, id)
		return false, nil
	}
	f.cancelled = append(f.cancelled, id)
	for k, o := range f.orders {
		if o.ID == id {
			o.Status = "cancelled"
			f.orders[k] = o
		}
	}
	return true, nil
}
func (f *fakeStore) OpenCancelRequest(context.Context, string, string) (bool, error) {
	return false, nil
}
func (f *fakeStore) CloseCancelRequest(context.Context, string, string, string, string) (bool, error) {
	return false, nil
}
func (f *fakeStore) CancelRequested(context.Context, string, string) (bool, error) { return false, nil }
func (f *fakeStore) DueCancelRequests(context.Context, time.Time) ([]DueCancel, error) {
	return nil, nil
}
func (f *fakeStore) CancelPaid(_ context.Context, id, _ string) error {
	for k, o := range f.orders {
		if o.ID != id {
			continue
		}
		switch o.Status {
		case "cancelled":
			return nil
		case "paid":
			f.cancelled = append(f.cancelled, id)
			o.Status = "cancelled"
			f.orders[k] = o
			return nil
		}
		return ErrCannotRefund
	}
	return ErrNotFound
}
func (f *fakeStore) OpenOrders(context.Context, string) ([]OpenHold, error) {
	var out []OpenHold
	for _, h := range f.holds {
		if !slices.Contains(f.cancelled, h.OrderID) && !slices.Contains(f.moved, h.OrderID) {
			out = append(out, h)
		}
	}
	return out, nil
}
func (f *fakeStore) ClaimRefund(context.Context, string, time.Time) (bool, error) { return true, nil }
func (f *fakeStore) Payable(_ context.Context, prov string, amount int64) (bool, error) {
	p, ok := f.payments[prov]
	if !ok {
		return false, ErrNotFound
	}
	return p.status != "captured" && p.order.Total == amount && p.order.Status != "cancelled", nil
}
func (f *fakeStore) StuckRefunds(context.Context, time.Time) ([]Stuck, error) { return f.stuck, nil }
func (f *fakeStore) AddPayment(_ context.Context, _ string, e payments.Engine, prov string, amount int64) error {
	f.payments[prov] = &fakePay{order: OrderRef{ID: orderID, Number: "NRV-1001", Total: amount}, owner: alice, engine: e.Name, mode: e.Mode, status: "created"}
	return nil
}
func (f *fakeStore) OpenPayment(_ context.Context, _ string) (OpenPayment, bool, error) {
	for prov, p := range f.payments {
		if p.status == "created" {
			return OpenPayment{ProviderOrderID: prov, Engine: p.engine, Mode: p.mode, Amount: p.order.Total}, true, nil
		}
	}
	return OpenPayment{}, false, nil
}
func (f *fakeStore) PaymentOwner(_ context.Context, prov string) (string, string, error) {
	p, ok := f.payments[prov]
	if !ok {
		return "", "", ErrNotFound
	}
	return p.owner, p.engine, nil
}
func (f *fakeStore) MarkPaid(_ context.Context, c Capture) (PaidResult, error) {
	p, ok := f.payments[c.ProviderOrderID]
	if !ok {
		return PaidResult{}, ErrNotFound
	}
	r := f.paidSay
	if r.Outcome == "" {
		r.Outcome = OutcomePaid
		if p.status == "captured" {
			r.Outcome = OutcomeAlready
		}
	}
	p.status = "captured"
	r.OrderID, r.Number, r.PaymentID, r.Engine, r.Mode, r.Amount = orderID, "NRV-1001", "pay-row", p.engine, p.mode, p.order.Total
	return r, nil
}
func (f *fakeStore) MarkFailed(_ context.Context, prov, _, _ string) error {
	if p, ok := f.payments[prov]; ok {
		p.status = "failed"
		return nil
	}
	return ErrNotFound
}
func (f *fakeStore) CapturedPayment(context.Context, string) (Paid, bool, error) {
	for _, p := range f.payments {
		if p.status == "captured" {
			return Paid{PaymentID: "pay-row", Engine: p.engine, Mode: p.mode, ProviderPaymentID: "x", Amount: p.order.Total}, true, nil
		}
	}
	return Paid{}, false, nil
}
func (f *fakeStore) OrderForRefund(_ context.Context, id string) (OrderRef, error) {
	for _, o := range f.orders {
		if o.ID == id {
			return o, nil
		}
	}
	return OrderRef{}, ErrNotFound
}
func (f *fakeStore) StartRefund(_ context.Context, _, paymentID string, _ int64, _, _ string) (RefundRow, error) {
	if r, ok := f.refunds[paymentID]; ok {
		return r, nil
	}
	r := RefundRow{ID: "refund-1", Status: "pending", Created: true, First: !f.hadRefund}
	f.refunds[paymentID] = r
	return r, nil
}
func (f *fakeStore) SetRefund(_ context.Context, _, status, prov string) error {
	f.refunds["pay-row"] = RefundRow{ID: "refund-1", Status: status, Provider: prov}
	return nil
}
func (f *fakeStore) SetRefundByProvider(context.Context, string, string, string) ([]string, error) {
	return nil, nil
}
func (f *fakeStore) EventSeen(_ context.Context, _, id string) (bool, error) {
	return f.events[id], nil
}
func (f *fakeStore) RecordEvent(_ context.Context, _, id, _ string) error {
	f.events[id] = true
	return nil
}
func (f *fakeStore) StaleOrders(context.Context, time.Time) ([]string, error) { return f.stale, nil }
func (f *fakeStore) AddEvent(_ context.Context, _, name string, details map[string]string, _ time.Time) error {
	f.steps = append(f.steps, strings.TrimSpace(strings.Join([]string{name, details["order"], details["code"]}, " ")))
	return nil
}

type secrets map[string]string

func (s secrets) Get(_ context.Context, n string) (string, error) {
	if v, ok := s[n]; ok {
		return v, nil
	}
	return "", storesecrets.ErrNotSet
}
func (s secrets) GetWithin(ctx context.Context, n string, _ time.Duration) (string, error) {
	return s.Get(ctx, n)
}

func newService(f *fakeStore) *Service {
	return &Service{Store: f, AllowSimulator: true, HashToken: func(t string) []byte { return []byte(t) }}
}

func TestPay(t *testing.T) {
	ctx := context.Background()
	good := PayRequest{AddressID: addrID, Key: payKey, Total: 149900}

	t.Run("signed out", func(t *testing.T) {
		if _, err := newService(newFake()).Pay(ctx, "", good); !errors.Is(err, ErrSignedOut) {
			t.Fatal(err)
		}
	})
	t.Run("bad requests", func(t *testing.T) {
		for _, r := range []PayRequest{{AddressID: addrID, Key: "short", Total: 1}, {AddressID: "x", Key: payKey, Total: 1}, {AddressID: addrID, Key: payKey}} {
			if _, err := newService(newFake()).Pay(ctx, "alice", r); !errors.Is(err, ErrBadRequest) {
				t.Errorf("%+v: %v", r, err)
			}
		}
	})
	t.Run("someone else's address", func(t *testing.T) {
		if _, err := newService(newFake()).Pay(ctx, "bob", good); !errors.Is(err, ErrNoAddress) {
			t.Fatal(err)
		}
	})
	t.Run("total changed since the page showed it", func(t *testing.T) {
		f := newFake()
		r := good
		r.Total = 100
		if _, err := newService(f).Pay(ctx, "alice", r); !errors.Is(err, ErrBagChanged) || len(f.orders) != 0 {
			t.Fatalf("%v, orders %d", err, len(f.orders))
		}
	})
	t.Run("switch unreadable", func(t *testing.T) {
		f := newFake()
		s := newService(f)
		s.Pick = func(context.Context, payments.Secrets) (payments.Engine, error) {
			return payments.Engine{}, errors.New("db down")
		}
		if _, err := s.Pay(ctx, "alice", good); !errors.Is(err, ErrUnavailable) || len(f.orders) != 0 {
			t.Fatalf("%v, orders %d", err, len(f.orders))
		}
	})
	t.Run("the same key for a changed total starts over and lets the first order go", func(t *testing.T) {
		f := newFake()
		s := newService(f)
		if _, err := s.Pay(ctx, "alice", good); err != nil {
			t.Fatal(err)
		}
		changed := good
		changed.Total = good.Total + 100
		if _, err := s.Pay(ctx, "alice", changed); !errors.Is(err, ErrStartOver) {
			t.Fatalf("want start over, got %v", err)
		}
		if len(f.cancelled) != 1 || len(f.payments) != 1 {
			t.Fatalf("the first order must be let go and no new payment opened: cancelled %v, payments %d", f.cancelled, len(f.payments))
		}
	})
	t.Run("the same key for a changed gift starts over and lets the first order go (U7)", func(t *testing.T) {
		f := newFake()
		s := newService(f)
		gift := good
		gift.Gift, gift.GiftNote = true, "Happy birthday, Riya."
		if _, err := s.Pay(ctx, "alice", gift); err != nil {
			t.Fatal(err)
		}
		if _, err := s.Pay(ctx, "alice", gift); err != nil || len(f.cancelled) != 0 {
			t.Fatalf("the same gift again must find the same order: %v, cancelled %v", err, f.cancelled)
		}
		changed := gift
		changed.GiftNote = "Happy anniversary."
		if _, err := s.Pay(ctx, "alice", changed); !errors.Is(err, ErrStartOver) || len(f.cancelled) != 1 {
			t.Fatalf("a changed note must start over: %v, cancelled %v", err, f.cancelled)
		}
	})
	t.Run("a gift note longer than the card is refused before any order", func(t *testing.T) {
		f := newFake()
		r := good
		r.Gift, r.GiftNote = true, strings.Repeat("a", 201)
		if _, err := newService(f).Pay(ctx, "alice", r); !errors.Is(err, ErrGiftNote) || len(f.orders) != 0 {
			t.Fatalf("%v, orders %d", err, len(f.orders))
		}
	})
	t.Run("simulator order, then a double tap finds it", func(t *testing.T) {
		f := newFake()
		s := newService(f)
		w, err := s.Pay(ctx, "alice", good)
		if err != nil {
			t.Fatal(err)
		}
		if w.Engine != payments.EngineSimulator || !w.Test || w.KeyID != "" || w.AmountPaise != 149900 || w.OrderNumber != "NRV-1001" || w.Name != "Alice" {
			t.Fatalf("window %+v", w)
		}
		if len(f.steps) != 0 {
			t.Fatalf("no visit, no step: %v", f.steps)
		}
		again, err := s.Pay(ctx, "alice", good)
		if err != nil || again.ProviderOrderID != w.ProviderOrderID || len(f.payments) != 1 {
			t.Fatalf("second tap %+v %v, payments %d", again, err, len(f.payments))
		}
		f.payments[w.ProviderOrderID].status = "failed"
		retry, err := s.Pay(ctx, "alice", good)
		if err != nil || retry.ProviderOrderID == w.ProviderOrderID || len(f.payments) != 2 {
			t.Fatalf("after a failed try a new payment opens: %+v %v", retry, err)
		}
	})
}

// Checkout carries the account's name, so the first address starts with the name just given in the welcome (U1).
func TestStartCarriesTheName(t *testing.T) {
	sum, err := newService(newFake()).Start(context.Background(), "alice", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if sum.Name != "Alice" || sum.Email != "a@example.invalid" {
		t.Fatalf("name %q email %q", sum.Name, sum.Email)
	}
}

// The Funnel's checkout steps (S9a-4c): checkout_open on each read, pay_start once, when Pay makes the order.
func TestCheckoutSteps(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	s := newService(f)
	const visit = "44444444-4444-4444-8444-444444444444"
	if _, err := s.Start(ctx, "alice", visit, ""); err != nil {
		t.Fatal(err)
	}
	r := PayRequest{AddressID: addrID, Key: payKey, Total: 149900, Visit: visit}
	for range 2 { // a double tap finds the first order and writes no second pay_start
		if _, err := s.Pay(ctx, "alice", r); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.Start(ctx, "alice", "not-a-visit", ""); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(f.steps, ","); got != "checkout_open,pay_start NRV-1001" {
		t.Fatalf("steps %q", got)
	}
}

func TestSimulate(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	s := newService(f)
	w, err := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Simulate(ctx, "bob", SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper: %v", err)
	}
	if _, err := s.Simulate(ctx, "alice", SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "maybe"}); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("bad outcome: %v", err)
	}
	if _, err := s.Simulate(ctx, "alice", SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "failed"}); !errors.Is(err, ErrNotPaid) {
		t.Fatalf("declined: %v", err)
	}
	f.payments[w.ProviderOrderID].status = "created"
	d, err := s.Simulate(ctx, "alice", SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"})
	if err != nil || !d.Paid || d.OrderNumber != "NRV-1001" {
		t.Fatalf("paid: %+v %v", d, err)
	}
	f.payments["rzp_order"] = &fakePay{owner: alice, engine: payments.EngineRazorpay, mode: "test"}
	if _, err := s.Simulate(ctx, "alice", SimulateRequest{ProviderOrderID: "rzp_order", Outcome: "paid"}); !errors.Is(err, ErrWrongEngine) {
		t.Fatalf("a Razorpay order cannot be paid in the test window: %v", err)
	}
}

func TestPaidButPiecesGoneIsRefunded(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	s := newService(f)
	w, _ := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900})
	f.paidSay = PaidResult{Outcome: OutcomeNeedsRefund, Why: "Every piece of the batch was reserved while you paid"}
	d, err := s.Simulate(ctx, "alice", SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"})
	if err != nil || d.Paid || !d.Refunded {
		t.Fatalf("%+v %v", d, err)
	}
	if r := f.refunds["pay-row"]; r.Status != "processed" || r.Provider == "" {
		t.Fatalf("the simulator refunds at once: %+v", r)
	}
}

func TestMissionControlRefund(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	s := newService(f)
	if _, err := s.Refund(ctx, orderID, "", "mc:x"); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("a reason is needed: %v", err)
	}
	w, _ := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900})
	if _, err := s.Refund(ctx, orderID, "Changed mind", "mc:x"); !errors.Is(err, ErrCannotRefund) {
		t.Fatalf("an unpaid order has nothing to refund: %v", err)
	}
	if _, err := s.Simulate(ctx, "alice", SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil {
		t.Fatal(err)
	}
	f.orders[payKey] = OrderRef{ID: orderID, Number: "NRV-1001", Status: "packed", Total: 149900}
	if _, err := s.Refund(ctx, orderID, "Changed mind", "mc:x"); !errors.Is(err, ErrCannotRefund) {
		t.Fatalf("a packed order is refunded in S10a1, not here: %v", err)
	}
	f.orders[payKey] = OrderRef{ID: orderID, Number: "NRV-1001", Status: "paid", Total: 149900}
	r, err := s.Refund(ctx, orderID, "Changed mind", "mc:x")
	if err != nil || r.Status != "processed" || len(f.cancelled) != 1 {
		t.Fatalf("refund %+v %v, cancelled %v", r, err, f.cancelled)
	}
	f.orders[payKey] = OrderRef{ID: orderID, Number: "NRV-1001", Status: "cancelled", Total: 149900}
	again, err := s.Refund(ctx, orderID, "Changed mind", "mc:x")
	if err != nil || again.Provider != r.Provider || len(f.cancelled) != 1 {
		t.Fatalf("a repeat makes no second refund: %+v %v", again, err)
	}
}

// TestRefundAfterItLeftUs is Mission Control's refund of an order that came back or was lost (13b-3d): only a
// returned order, never cancelled again, and the shopper gets the email for what happened, once.
func TestRefundAfterItLeftUs(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	s := newService(f)
	var mails []string
	s.Notify = func(_ context.Context, _ string, kind string) { mails = append(mails, kind) }
	w, _ := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900})
	if _, err := s.Simulate(ctx, "alice", SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil {
		t.Fatal(err)
	}
	mails = nil
	for _, after := range []string{"", "gone", "cancelled"} {
		if _, err := s.RefundReturned(ctx, orderID, "Came back", "mc:x", after); !errors.Is(err, ErrBadRequest) {
			t.Fatalf("after %q: %v", after, err)
		}
	}
	for _, status := range []string{"paid", "shipped", "delivered", "cancelled"} {
		f.orders[payKey] = OrderRef{ID: orderID, Number: "NRV-1001", Status: status, Total: 149900}
		if _, err := s.RefundReturned(ctx, orderID, "Came back", "mc:x", "came_back"); !errors.Is(err, ErrCannotRefund) {
			t.Fatalf("a %s order is not refunded as returned: %v", status, err)
		}
	}
	f.orders[payKey] = OrderRef{ID: orderID, Number: "NRV-1001", Status: "returned", Total: 149900}
	r, err := s.RefundReturned(ctx, orderID, "Lost by the courier", "mc:x", "lost")
	if err != nil || r.Status != "processed" || len(f.cancelled) != 0 {
		t.Fatalf("refund %+v %v, cancelled %v", r, err, f.cancelled)
	}
	again, err := s.RefundReturned(ctx, orderID, "Lost by the courier", "mc:x", "lost")
	if err != nil || again.Provider != r.Provider {
		t.Fatalf("a repeat makes no second refund: %+v %v", again, err)
	}
	if len(mails) != 1 || mails[0] != MailLost {
		t.Fatalf("emails %v, want one lost email", mails)
	}
	// A refund that failed at the payment engine and is sent again is a new refund row, but not the order's first:
	// the shopper was emailed with the first, so no second email.
	delete(f.refunds, payKey)
	delete(f.refunds, "pay-row")
	for k := range f.refunds {
		delete(f.refunds, k)
	}
	f.hadRefund = true
	if _, err := s.RefundReturned(ctx, orderID, "Lost by the courier", "mc:x", "lost"); err != nil {
		t.Fatal(err)
	}
	if len(mails) != 1 {
		t.Fatalf("a refund sent again after a failed one emailed again: %v", mails)
	}
}

func hookSign(secret string, body []byte) string {
	m := hmac.New(sha256.New, []byte(secret))
	m.Write(body)
	return hex.EncodeToString(m.Sum(nil))
}

func TestWebhook(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	f.payments["order_R"] = &fakePay{order: OrderRef{ID: orderID, Number: "NRV-1001", Total: 149900}, owner: alice, engine: payments.EngineRazorpay, mode: "test", status: "created"}
	s := newService(f)
	s.Secrets = secrets{payments.SecretKeyID: "rzp_test_1", payments.SecretKeySecret: "k", payments.SecretWebhookSecret: "hook"}
	body := []byte(`{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_R","order_id":"order_R","amount":149900,"status":"captured","method":"upi"}}}}`)

	if err := s.Webhook(ctx, body, hookSign("wrong", body)); !errors.Is(err, payments.ErrBadSignal) {
		t.Fatalf("wrong signature: %v", err)
	}
	if f.payments["order_R"].status != "created" || len(f.events) != 0 {
		t.Fatal("a refused webhook changes nothing")
	}
	if err := s.Webhook(ctx, body, hookSign("hook", body)); err != nil {
		t.Fatal(err)
	}
	if f.payments["order_R"].status != "captured" || len(f.events) != 1 {
		t.Fatal("captured webhook marks paid and is recorded once")
	}
	f.paidSay = PaidResult{Outcome: OutcomeNeedsRefund}
	if err := s.Webhook(ctx, body, hookSign("hook", body)); err != nil || len(f.refunds) != 0 {
		t.Fatalf("a replay is ignored: %v, refunds %d", err, len(f.refunds))
	}
	if err := (&Service{Store: f}).Webhook(ctx, body, hookSign("hook", body)); !errors.Is(err, payments.ErrBadSignal) {
		t.Fatalf("no keys saved refuses every webhook: %v", err)
	}
}

func TestSweep(t *testing.T) {
	f := newFake()
	f.stale = []string{"a", "b"}
	n, err := newService(f).Sweep(context.Background())
	if err != nil || n != 2 || len(f.cancelled) != 2 {
		t.Fatalf("%d %v %v", n, err, f.cancelled)
	}
}

// A review shows the writer's name, so an account without one is sent to the welcome first, from either door.
func TestReviewNeedsName(t *testing.T) {
	b := &Book{Service: newService(newFake())}
	w := ReviewWrite{Stars: 5, Body: "Lovely leather, sits well."}
	if _, err := b.WriteOpenReview(context.Background(), "nameless", "a-belt", w); !errors.Is(err, ErrNameNeeded) {
		t.Errorf("open review without a name = %v, want ErrNameNeeded", err)
	}
	// From the order page: the order is theirs, and the write itself is never reached (it would panic here).
	b.Records = ownedOrder{}
	if _, err := b.WriteReview(context.Background(), "nameless", "NRV-1042", "11111111-1111-1111-1111-111111111111", w); !errors.Is(err, ErrNameNeeded) {
		t.Errorf("order review without a name = %v, want ErrNameNeeded", err)
	}
}

// ownedOrder says every order belongs to whoever asks; anything else it is asked panics.
type ownedOrder struct{ Records }

func (ownedOrder) OrderState(context.Context, string, string) (string, string, error) {
	return "order-1", "delivered", nil
}

func TestGiftNote(t *testing.T) {
	cases := []struct {
		name string
		gift bool
		in   string
		want string
		err  error
	}{
		{"not a gift keeps no note", false, "Hello", "", nil},
		{"a gift without a note", true, "", "", nil},
		{"tidied like review words", true, "  For you,\x00 Riya.\u200b \r\n\r\n\r\nLove, A. ", "For you, Riya.\n\nLove, A.", nil},
		{"200 letters fit", true, strings.Repeat("é", 200), strings.Repeat("é", 200), nil},
		{"201 letters do not", true, strings.Repeat("a", 201), "", ErrGiftNote},
		{"four lines fit", true, "a\nb\nc\nd", "a\nb\nc\nd", nil},
		{"five lines do not", true, "a\nb\nc\nd\ne", "", ErrGiftNote},
		// Every language and emoji a shopper might write is kept as written (U7).
		{"french", true, "Joyeux anniversaire, Élodie ! Ça te va à ravir.", "Joyeux anniversaire, Élodie ! Ça te va à ravir.", nil},
		{"japanese", true, "お誕生日おめでとう。\nいつまでも元気でね。", "お誕生日おめでとう。\nいつまでも元気でね。", nil},
		{"punjabi", true, "ਜਨਮਦਿਨ ਮੁਬਾਰਕ ਵੀਰ ਜੀ 🎂", "ਜਨਮਦਿਨ ਮੁਬਾਰਕ ਵੀਰ ਜੀ 🎂", nil},
		{"arabic", true, "عيد ميلاد سعيد", "عيد ميلاد سعيد", nil},
		{"emoji, flag and skin tone", true, "🤠🇮🇳👍🏽❤️", "🤠🇮🇳👍🏽❤️", nil},
		{"joined emoji stay joined", true, "From all of us 👨\u200d👩\u200d👧", "From all of us 👨\u200d👩\u200d👧", nil},
		{"a joiner inside a word stays", true, "क्\u200dष", "क्\u200dष", nil},
		{"joiners alone are no note", true, " \u200d\u200c ", "", nil},
		{"hidden direction and invisible signs go", true, "Love\u202e\u2066 you\u200b\u2060\ufeff", "Love you", nil},
		{"an accent typed as a second sign joins its letter, so the card prints it in place", true, "Rene\u0301e, c\u0327a", "Renée, ça", nil},
	}
	for _, c := range cases {
		got, err := giftNote(c.gift, c.in)
		if got != c.want || !errors.Is(err, c.err) {
			t.Errorf("%s: %q %v, want %q %v", c.name, got, err, c.want, c.err)
		}
	}
}

func TestTrackHidesAGiftsPrices(t *testing.T) {
	o := OrderPage{OrderLine: OrderLine{Total: 149900, Discount: 100, Code: "RIYA10"}, Subtotal: 150000, Delivery: 0, Gift: true, GiftNote: "For you.",
		Lines: []OrderPiece{{Name: "Belt", Price: 150000, Total: 150000, Discount: 100}}}
	o.hidePrivate()
	if o.Total != 0 || o.Subtotal != 0 || o.Discount != 0 || o.Code != "" || o.Lines[0].Price != 0 || o.Lines[0].Total != 0 || o.Lines[0].Discount != 0 {
		t.Fatalf("a gift's tracking still shows prices: %+v", o)
	}
	if !o.Gift || o.GiftNote != "" || o.Lines[0].Name != "Belt" {
		t.Fatalf("gift %v, note %q, piece %q", o.Gift, o.GiftNote, o.Lines[0].Name)
	}
	plain := OrderPage{OrderLine: OrderLine{Total: 149900}, Lines: []OrderPiece{{Price: 149900}}}
	plain.hidePrivate()
	if plain.Total != 149900 || plain.Lines[0].Price != 149900 {
		t.Fatal("an order that is not a gift keeps its prices on Track your order")
	}
}
