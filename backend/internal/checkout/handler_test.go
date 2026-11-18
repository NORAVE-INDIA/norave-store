package checkout

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
)

func router(h *Handler) http.Handler {
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) { Routes(r, h) })
	r.Route("/internal/v1", func(r chi.Router) { InternalRoutes(r, h) })
	r.Route("/hooks/v1", func(r chi.Router) { HookRoutes(r, h) })
	return r
}

func TestHandlerRefusals(t *testing.T) {
	f := newFake()
	svc := newService(f)
	svc.Secrets = secrets{"razorpay_key_id": "rzp_test_1", "razorpay_key_secret": "k", "razorpay_webhook_secret": "hook"}
	h := router(&Handler{Service: svc, Keys: internalcall.Keys{"k1": []byte("0123456789abcdef0123456789abcdef")}})
	cases := []struct {
		name, method, path, body string
		header                   map[string]string
		want                     int
		code                     string
	}{
		{"checkout signed out", "GET", "/v1/checkout/", "", nil, 401, "SIGNED_OUT"},
		{"pay with unknown field", "POST", "/v1/checkout/pay", `{"address_id":"x","key":"k","total_paise":1,"price":1}`, map[string]string{SessionHeader: "alice"}, 400, "BAD_JSON"},
		{"pay with a short key", "POST", "/v1/checkout/pay", `{"address_id":"` + addrID + `","key":"short","total_paise":1}`, map[string]string{SessionHeader: "alice"}, 400, "BAD_REQUEST"},
		{"webhook unsigned", "POST", "/hooks/v1/razorpay", `{"event":"payment.captured"}`, map[string]string{"X-Razorpay-Event-Id": "evt_1"}, 400, "INVALID_SIGNATURE"},
		{"refund unsigned", "POST", "/internal/v1/orders/" + orderID + "/refund", `{"reason":"x","actor":"mc:00000000-0000-0000-0000-000000000000"}`, nil, 401, "INVALID_SIGNATURE"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			req := httptest.NewRequest(c.method, c.path, strings.NewReader(c.body))
			req.Header.Set("Content-Type", "application/json")
			for k, v := range c.header {
				req.Header.Set(k, v)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, req)
			if w.Code != c.want || !strings.Contains(w.Body.String(), c.code) {
				t.Fatalf("%d %s", w.Code, w.Body.String())
			}
		})
	}
	if len(f.orders) != 0 || len(f.refunds) != 0 {
		t.Fatal("refused calls change nothing")
	}
}
