package payments

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
)

type fakeSecrets map[string]string

func (f fakeSecrets) Get(_ context.Context, name string) (string, error) {
	if v, ok := f[name]; ok {
		return v, nil
	}
	return "", storesecrets.ErrNotSet
}

func (f fakeSecrets) GetWithin(ctx context.Context, name string, _ time.Duration) (string, error) {
	return f.Get(ctx, name)
}

type brokenSecrets struct{}

func (brokenSecrets) Get(context.Context, string) (string, error) { return "", errors.New("db down") }
func (brokenSecrets) GetWithin(context.Context, string, time.Duration) (string, error) {
	return "", errors.New("db down")
}

func TestPick(t *testing.T) {
	test := fakeSecrets{SecretKeyID: "rzp_test_1", SecretKeySecret: "s"}
	live := fakeSecrets{SecretKeyID: "rzp_live_1", SecretKeySecret: "s"}
	with := func(f fakeSecrets, engine string) fakeSecrets {
		out := fakeSecrets{SecretEngine: engine}
		for k, v := range f {
			out[k] = v
		}
		return out
	}
	cases := []struct {
		name   string
		s      Secrets
		engine string
		mode   string
		live   bool
	}{
		{"no secrets reader", nil, EngineSimulator, "test", false},
		{"nothing saved", fakeSecrets{}, EngineSimulator, "test", false},
		{"simulator", with(test, "simulator"), EngineSimulator, "test", false},
		{"unknown position", with(test, "paypal"), EngineSimulator, "test", false},
		{"razorpay test", with(test, "razorpay_test"), EngineRazorpay, "test", false},
		{"razorpay live", with(live, "razorpay_live"), EngineRazorpay, "live", true},
		{"live asked, test keys", with(test, "razorpay_live"), EngineSimulator, "test", false},
		{"test asked, live keys", with(live, "razorpay_test"), EngineSimulator, "test", false},
		{"no secret", fakeSecrets{SecretEngine: "razorpay_test", SecretKeyID: "rzp_test_1"}, EngineSimulator, "test", false},
	}
	for _, c := range cases {
		e, err := Pick(context.Background(), c.s)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if e.Name != c.engine || e.Mode != c.mode || e.Live() != c.live {
			t.Errorf("%s: got %s %s live=%v", c.name, e.Name, e.Mode, e.Live())
		}
	}
	if _, err := Pick(context.Background(), brokenSecrets{}); err == nil {
		t.Error("a database problem must stop checkout, not fall back")
	}
}

func TestVerifyReturnAndWebhook(t *testing.T) {
	r := &Razorpay{KeyID: "rzp_test_1", KeySecret: "key-secret", WebhookSecret: "hook-secret"}
	good := sign("key-secret", "order_1|pay_1")
	if !r.VerifyReturn("order_1", "pay_1", good) || !r.VerifyReturn("order_1", "pay_1", strings.ToUpper(good)) {
		t.Fatal("a right signature must pass")
	}
	for _, c := range [][3]string{{"order_2", "pay_1", good}, {"order_1", "pay_2", good}, {"order_1", "pay_1", ""}, {"order_1", "pay_1", "00"}} {
		if r.VerifyReturn(c[0], c[1], c[2]) {
			t.Errorf("must fail: %v", c)
		}
	}
	body := []byte(`{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1","order_id":"order_1","amount":299900,"status":"captured","method":"upi"}}}}`)
	ev, err := r.ParseWebhook(body, sign("hook-secret", string(body)))
	if err != nil || ev.Kind != "payment.captured" || ev.Payment.ID != "pay_1" || ev.Payment.AmountPaise != 299900 || ev.Payment.Method != "upi" {
		t.Fatalf("webhook: %+v %v", ev, err)
	}
	if _, err := r.ParseWebhook(body, sign("key-secret", string(body))); !errors.Is(err, ErrBadSignal) {
		t.Fatal("signed with the wrong secret must be refused")
	}
	tampered := []byte(strings.Replace(string(body), "299900", "100", 1))
	if _, err := r.ParseWebhook(tampered, sign("hook-secret", string(body))); !errors.Is(err, ErrBadSignal) {
		t.Fatal("a changed body must be refused")
	}
	if _, err := (&Razorpay{}).ParseWebhook(body, "x"); !errors.Is(err, ErrBadSignal) {
		t.Fatal("no webhook secret saved must refuse every webhook")
	}
}

func TestRazorpayCalls(t *testing.T) {
	var seen []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, pass, _ := r.BasicAuth()
		seen = append(seen, r.Method+" "+r.URL.Path)
		if user != "rzp_test_1" || pass != "right" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		switch r.URL.Path {
		case "/orders":
			if body["amount"] != float64(299900) || body["currency"] != "INR" || body["receipt"] != "NRV-1001" {
				t.Errorf("order body %v", body)
			}
			_, _ = w.Write([]byte(`{"id":"order_X","amount":299900}`))
		case "/payments/pay_1":
			_, _ = w.Write([]byte(`{"id":"pay_1","order_id":"order_X","amount":299900,"status":"authorized","method":"card"}`))
		case "/payments/pay_1/capture":
			_, _ = w.Write([]byte(`{"id":"pay_1","order_id":"order_X","amount":299900,"status":"captured","method":"card"}`))
		case "/payments/pay_1/refund":
			_, _ = w.Write([]byte(`{"id":"rfnd_1","payment_id":"pay_1","amount":299900,"status":"processed"}`))
		case "/payments/pay_bad/refund":
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"error":{"description":"The payment has been fully refunded already"}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()
	r := &Razorpay{KeyID: "rzp_test_1", KeySecret: "right", Base: srv.URL}
	ctx := context.Background()
	if id, err := r.CreateOrder(ctx, "NRV-1001", 299900, "o-1"); err != nil || id != "order_X" {
		t.Fatalf("create: %q %v", id, err)
	}
	if p, err := r.FetchPayment(ctx, "pay_1"); err != nil || p.Status != "authorized" || p.OrderID != "order_X" {
		t.Fatalf("fetch: %+v %v", p, err)
	}
	if p, err := r.Capture(ctx, "pay_1", 299900); err != nil || p.Status != "captured" {
		t.Fatalf("capture: %+v %v", p, err)
	}
	if f, err := r.RefundPayment(ctx, "pay_1", 299900, "rf-1"); err != nil || f.ID != "rfnd_1" || f.Status != "processed" {
		t.Fatalf("refund: %+v %v", f, err)
	}
	if _, err := r.RefundPayment(ctx, "pay_bad", 1, "rf-2"); !errors.Is(err, ErrRefused) || !strings.Contains(err.Error(), "fully refunded") {
		t.Fatalf("refused refund: %v", err)
	}
	if _, err := r.FetchPayment(ctx, "pay_none"); !errors.Is(err, ErrNotPayment) {
		t.Fatalf("unknown payment: %v", err)
	}
	if _, err := (&Razorpay{KeyID: "rzp_test_1", KeySecret: "wrong", Base: srv.URL}).CreateOrder(ctx, "NRV-1", 100, "o"); !errors.Is(err, ErrBadKeys) {
		t.Fatalf("wrong keys: %v", err)
	}
	if len(seen) == 0 {
		t.Fatal("no calls made")
	}
}

// lockedSecrets are saved, but with another server's key.
type lockedSecrets struct{}

func (lockedSecrets) Get(context.Context, string) (string, error) {
	return "", fmt.Errorf("decrypt store secret x: %w: authentication failed", storesecrets.ErrUnreadable)
}
func (l lockedSecrets) GetWithin(ctx context.Context, name string, _ time.Duration) (string, error) {
	return l.Get(ctx, name)
}

func TestSettingsSavedWithAnotherKeyCountAsNotSaved(t *testing.T) {
	ctx := context.Background()
	e, err := Pick(ctx, lockedSecrets{})
	if err != nil || e.Name != EngineSimulator || e.Live() {
		t.Fatalf("unreadable settings must fall back to the test checkout, never live: %+v %v", e, err)
	}
	if rz, err := Keys(ctx, lockedSecrets{}); err != nil || rz != nil {
		t.Fatalf("unreadable keys are no keys: %+v %v", rz, err)
	}
}

// A refund sent again after its answer was lost is found by its receipt, so the money is never given back twice; a
// failed one is not taken as made.
func TestFindRefund(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/payments/pay_1/refunds" {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(`{"entity":"collection","count":3,"items":[
			{"id":"rfnd_a","payment_id":"pay_1","amount":100,"status":"failed","receipt":"row-1"},
			{"id":"rfnd_b","payment_id":"pay_1","amount":100,"status":"processed","receipt":"row-1"},
			{"id":"rfnd_c","payment_id":"pay_1","amount":200,"status":"pending","receipt":"row-2"}]}`))
	}))
	defer srv.Close()
	r := &Razorpay{KeyID: "rzp_test_1", KeySecret: "s", Base: srv.URL}
	ctx := context.Background()
	if f, ok, err := r.FindRefund(ctx, "pay_1", "row-1"); err != nil || !ok || f.ID != "rfnd_b" {
		t.Fatalf("row-1: %+v %v %v", f, ok, err)
	}
	if _, ok, err := r.FindRefund(ctx, "pay_1", "row-3"); err != nil || ok {
		t.Fatalf("row-3 was never sent: %v %v", ok, err)
	}
	if _, _, err := r.FindRefund(ctx, "pay_2", "row-1"); err == nil {
		t.Fatal("an unknown payment answers an error")
	}
}
