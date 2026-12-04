package checkout

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
)

// No order is ever paid without money: these are the ways it could go wrong, each refused.

func TestProductionNeverUsesTheTestCheckout(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	s := newService(f)
	s.AllowSimulator = false
	if _, err := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900}); !errors.Is(err, ErrUnavailable) || len(f.orders) != 0 {
		t.Fatalf("no Razorpay on production means no checkout, not a free one: %v, orders %d", err, len(f.orders))
	}
	if _, err := s.Start(ctx, "alice", "", ""); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("start: %v", err)
	}
	// An order opened on the simulator earlier cannot be paid in the test window once it is switched off.
	f.payments["sim_order_x"] = &fakePay{order: OrderRef{ID: orderID, Total: 149900}, owner: alice, engine: payments.EngineSimulator, mode: "test", status: "created"}
	if _, err := s.Simulate(ctx, "alice", SimulateRequest{ProviderOrderID: "sim_order_x", Outcome: "paid"}); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("test window on production: %v", err)
	}
	if f.payments["sim_order_x"].status != "created" {
		t.Fatal("nothing was paid")
	}
}

func TestSwitchMovingDuringCheckoutStartsOver(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	s := newService(f)
	if _, err := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900}); err != nil {
		t.Fatal(err)
	}
	// The order was placed on the simulator; the switch now says Razorpay live.
	s.Pick = func(context.Context, payments.Secrets) (payments.Engine, error) {
		return payments.Engine{Name: payments.EngineRazorpay, Mode: "live", Razorpay: &payments.Razorpay{KeyID: "rzp_live_1"}}, nil
	}
	if _, err := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900}); !errors.Is(err, ErrStartOver) {
		t.Fatalf("a test order is never paid with another kind of payment: %v", err)
	}
	if len(f.payments) != 1 || len(f.cancelled) != 1 {
		t.Fatalf("no second payment is opened and the old checkout is let go: payments %d, cancelled %v", len(f.payments), f.cancelled)
	}
}

func TestExpiredHoldStartsOver(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	s := newService(f)
	start := time.Now()
	s.Now = func() time.Time { return start }
	if _, err := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900}); err != nil {
		t.Fatal(err)
	}
	s.Now = func() time.Time { return start.Add(HoldFor + time.Minute) }
	if _, err := s.Pay(ctx, "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900}); !errors.Is(err, ErrStartOver) {
		t.Fatalf("paying after the hold ran out could buy a piece already sold: %v", err)
	}
}

func TestNewPayLetsTheOldestCheckoutGo(t *testing.T) {
	f := newFake()
	at := time.Date(2026, 11, 25, 18, 0, 0, 0, time.UTC)
	f.holds = []OpenHold{{"old-1", at}, {"old-2", at.Add(time.Minute)}, {"old-3", at.Add(2 * time.Minute)}}
	if _, err := newService(f).Pay(context.Background(), "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900}); err != nil {
		t.Fatalf("a shopper at the limit must be able to start again: %v", err)
	}
	if len(f.cancelled) != 1 || f.cancelled[0] != "old-1" || len(f.orders) != 1 {
		t.Fatalf("only the oldest checkout is let go, then the new one is made: cancelled %v, orders %d", f.cancelled, len(f.orders))
	}
}

func TestRefusedPayLetsNoCheckoutGo(t *testing.T) {
	f := newFake()
	at := time.Date(2026, 11, 25, 18, 0, 0, 0, time.UTC)
	f.holds = []OpenHold{{"old-1", at}, {"old-2", at}, {"old-3", at}}
	if _, err := newService(f).Pay(context.Background(), "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 100}); !errors.Is(err, ErrBagChanged) {
		t.Fatalf("a page showing an old total must be refused: %v", err)
	}
	if len(f.cancelled) != 0 {
		t.Fatalf("a Pay that is refused must not cost the shopper an older checkout: %v", f.cancelled)
	}
}

func TestSecondPayAtOnceFindsTheRoomTheFirstMade(t *testing.T) {
	f := newFake()
	at := time.Date(2026, 11, 25, 18, 0, 0, 0, time.UTC)
	f.holds = []OpenHold{{"old-1", at}, {"old-2", at.Add(time.Minute)}, {"old-3", at.Add(2 * time.Minute)}}
	// Both taps read the same three; the other tap let old-1 go first, so this one finds it no longer open.
	f.gone = map[string]bool{"old-1": true}
	if err := newService(f).makeRoom(context.Background(), alice); err != nil {
		t.Fatal(err)
	}
	if len(f.cancelled) != 0 {
		t.Fatalf("room was already made, so nothing more may go: %v", f.cancelled)
	}
}

func TestNewPayPassesOverACheckoutBeingPaid(t *testing.T) {
	f := newFake()
	at := time.Date(2026, 11, 25, 18, 0, 0, 0, time.UTC)
	f.holds = []OpenHold{{"paying", at}, {"old-2", at.Add(time.Minute)}, {"old-3", at.Add(2 * time.Minute)}}
	f.keep = map[string]bool{"paying": true}
	if _, err := newService(f).Pay(context.Background(), "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900}); err != nil {
		t.Fatalf("an abandoned checkout behind one being paid should make room: %v", err)
	}
	if len(f.cancelled) != 1 || f.cancelled[0] != "old-2" {
		t.Fatalf("the next oldest is let go, the one being paid is kept: %v", f.cancelled)
	}
}

func TestOpenCheckoutsAreCapped(t *testing.T) {
	f := newFake()
	free := time.Date(2026, 11, 25, 18, 6, 0, 0, time.UTC)
	f.holds = []OpenHold{{"paying", free}, {"old-2", free.Add(time.Minute)}, {"old-3", free.Add(2 * time.Minute)}}
	// Money is arriving for every one of them, so none can be let go.
	f.keep = map[string]bool{"paying": true, "old-2": true, "old-3": true}
	_, err := newService(f).Pay(context.Background(), "alice", PayRequest{AddressID: addrID, Key: payKey, Total: 149900})
	if !errors.Is(err, ErrTooManyOpen) || len(f.orders) != 0 {
		t.Fatalf("one account cannot hold the whole stock: %v", err)
	}
	// The shopper is told when they can pay again, on the house's clock, and the page gets the seconds to count.
	msg, fields := tooManyOpen(err, free.Add(-2*time.Minute-30*time.Second+time.Millisecond))
	if msg != "You have checkouts still open. You can try again at 11:36 PM IST." || fields["retry_in"] != "150" {
		t.Fatalf("message %q, fields %v", msg, fields)
	}
	if _, fields := tooManyOpen(err, free.Add(time.Second)); fields["retry_in"] != "1" {
		t.Fatalf("a hold just ended still waits a second, got %v", fields)
	}
	if msg, fields := tooManyOpen(ErrTooManyOpen, free); msg != "You have checkouts still open. Please try again in a few minutes." || fields != nil {
		t.Fatalf("without a time: %q %v", msg, fields)
	}
}

func TestConfirmRefusesAPaymentOfAnotherOrder(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	f.payments["order_A"] = &fakePay{order: OrderRef{ID: orderID, Total: 149900}, owner: alice, engine: payments.EngineRazorpay, mode: "test", status: "created"}
	// Razorpay says the payment belongs to order_B, though the window signed order_A with it.
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"id":"pay_1","order_id":"order_B","amount":149900,"currency":"INR","status":"captured"}`))
	}))
	defer srv.Close()
	s := newService(f)
	s.Secrets = secrets{payments.SecretKeyID: "rzp_test_1", payments.SecretKeySecret: "k"}
	m := hmac.New(sha256.New, []byte("k"))
	m.Write([]byte("order_A|pay_1"))
	sig := hex.EncodeToString(m.Sum(nil))
	s.RazorpayBase = srv.URL
	if _, err := s.Confirm(ctx, "alice", ConfirmRequest{ProviderOrderID: "order_A", PaymentID: "pay_1", Signature: "00" + sig[2:]}); !errors.Is(err, ErrNotPaid) {
		t.Fatalf("a wrong signature is never paid: %v", err)
	}
	if _, err := s.Confirm(ctx, "bob", ConfirmRequest{ProviderOrderID: "order_A", PaymentID: "pay_1", Signature: sig}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another shopper's order: %v", err)
	}
	if _, err := s.Confirm(ctx, "alice", ConfirmRequest{ProviderOrderID: "order_A", PaymentID: "pay_1", Signature: sig}); !errors.Is(err, ErrNotPaid) {
		t.Fatalf("a payment Razorpay says belongs to another order never pays this one: %v", err)
	}
	if f.payments["order_A"].status != "created" {
		t.Fatal("nothing was paid")
	}
}

func TestAuthorisedPaymentIsNotTakenForAnOrderThatCannotBeFilled(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	f.payments["order_C"] = &fakePay{order: OrderRef{ID: orderID, Total: 149900, Status: "cancelled"}, owner: alice, engine: payments.EngineRazorpay, mode: "test", status: "created"}
	captures := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/payments/pay_C/capture" {
			captures++
		}
		_, _ = w.Write([]byte(`{"id":"pay_C","order_id":"order_C","amount":149900,"currency":"INR","status":"captured"}`))
	}))
	defer srv.Close()
	s := newService(f)
	s.Secrets = secrets{payments.SecretKeyID: "rzp_test_1", payments.SecretKeySecret: "k", payments.SecretWebhookSecret: "hook"}
	s.RazorpayBase = srv.URL
	body := []byte(`{"event":"payment.authorized","payload":{"payment":{"entity":{"id":"pay_C","order_id":"order_C","amount":149900,"currency":"INR","status":"authorized"}}}}`)
	if err := s.Webhook(ctx, body, hookSign("hook", body)); err != nil {
		t.Fatal(err)
	}
	if captures != 0 || f.payments["order_C"].status != "created" {
		t.Fatalf("money was taken for a cancelled order: captures %d", captures)
	}
}

func TestARefusedRefundWaitsAndIsSentAgain(t *testing.T) {
	ctx := context.Background()
	f := newFake()
	f.orders[payKey] = OrderRef{ID: orderID, Number: "NRV-1001", Status: "paid", Total: 149900}
	f.payments["order_R"] = &fakePay{order: OrderRef{ID: orderID, Total: 149900}, owner: alice, engine: payments.EngineRazorpay, mode: "test", status: "captured"}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/refund") {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"error":{"description":"Your account does not have enough balance"}}`))
			return
		}
		_, _ = w.Write([]byte(`{"id":"x","status":"captured","currency":"INR"}`))
	}))
	defer srv.Close()
	s := newService(f)
	s.Secrets = secrets{payments.SecretKeyID: "rzp_test_1", payments.SecretKeySecret: "k"}
	s.RazorpayBase = srv.URL
	row, err := s.Refund(ctx, orderID, "Changed mind", "mc:00000000-0000-4000-8000-000000000000")
	if !errors.Is(err, ErrRefundNotReady) || row.Status != "pending" {
		t.Fatalf("a refusal for now is never final: %+v %v", row, err)
	}
	if r := f.refunds["pay-row"]; r.Status != "pending" {
		t.Fatalf("the refund still waits to be sent: %+v", r)
	}
}
