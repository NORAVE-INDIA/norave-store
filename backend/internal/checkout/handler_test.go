package checkout

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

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
		{"return pickup unsigned", "POST", "/internal/v1/orders/" + orderID + "/returns/R-1001/pickup", `{"actor":"mc:00000000-0000-0000-0000-000000000000","courier":"Delhivery","tracking":"1490811234567"}`, nil, 401, "INVALID_SIGNATURE"},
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

// linkRecords answers only the tracking link look up; the session path is never reached in these cases.
type linkRecords struct{ Records }

func (linkRecords) OrderIDByLink(_ context.Context, number, key string) (string, error) {
	if number == "NRV-1001" && key == strings.Repeat("k", 40) {
		return "3f1c2a9e-8b7d-4c6a-9e2f-1a2b3c4d5e6f", nil
	}
	return "", ErrNotFound
}

// A tracking link's key, sent in its header, alone decides which room opens: the right key opens its order's room even
// beside a session that does not own it, and a wrong key opens nothing.
func TestLiveRoomByTrackKey(t *testing.T) {
	h := router(&Handler{Book: &Book{Service: newService(newFake()), Records: linkRecords{}}})
	ask := func(key, session string) (int, string) {
		req := httptest.NewRequest("GET", "/v1/orders/nrv-1001/live", nil)
		req.Header.Set(TrackKeyHeader, key)
		if session != "" {
			req.Header.Set(SessionHeader, session)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		return w.Code, w.Body.String()
	}
	if code, body := ask(strings.Repeat("k", 40), "someone-else"); code != 200 || !strings.Contains(body, "order-3f1c2a9e") {
		t.Errorf("the right key beside another session: %d %s", code, body)
	}
	if code, _ := ask(strings.Repeat("x", 40), "alice"); code != 404 {
		t.Errorf("a wrong key must not fall back to the session: %d", code)
	}
	if code, _ := ask("short", ""); code != 404 {
		t.Errorf("a malformed key: %d", code)
	}
}

// The product page's delivery dates come from the window, counted from the service's clock.
// The day for one pin code (5a4): the last day the piece may leave (2 to 4 days, Thursday) plus Shiprocket's pick of
// courier's 3 days, Sunday skipped; no courier says so; when the store cannot ask, 204 keeps the general window.
func TestDeliveryToPin(t *testing.T) {
	svc := newService(newFake())
	svc.Now = func() time.Time { v, _ := time.Parse(time.RFC3339, "2026-11-19T12:00:00+05:30"); return v }
	days := func(_ context.Context, pin string) (int, bool, bool) {
		switch pin[0] {
		case '9':
			return 0, false, true
		case '7':
			return 0, false, false
		case '6':
			return 0, true, true
		}
		return 3, true, true
	}
	for _, c := range []struct {
		path, want string
		code       int
		h          *Handler
	}{
		{"/v1/delivery/110005", `{"reaches":true,"arrive_by":"2026-11-27"}`, 200, &Handler{Service: svc, CourierDays: days}},
		{"/v1/delivery/900001", `{"reaches":false}`, 200, &Handler{Service: svc, CourierDays: days}},
		{"/v1/delivery/700001", "", 204, &Handler{Service: svc, CourierDays: days}},
		{"/v1/delivery/600001", "", 204, &Handler{Service: svc, CourierDays: days}},
		{"/v1/delivery/110005", "", 204, &Handler{Service: svc}},
		{"/v1/delivery/011005", "", 404, &Handler{Service: svc, CourierDays: days}},
		{"/v1/delivery/12345", "", 404, &Handler{Service: svc, CourierDays: days}},
	} {
		w := httptest.NewRecorder()
		router(c.h).ServeHTTP(w, httptest.NewRequest("GET", c.path, nil))
		if w.Code != c.code || (c.want != "" && strings.TrimSpace(w.Body.String()) != c.want) {
			t.Errorf("%s = %d %s", c.path, w.Code, w.Body.String())
		}
	}
}

func TestDeliveryDates(t *testing.T) {
	svc := newService(newFake())
	svc.Now = func() time.Time { v, _ := time.Parse(time.RFC3339, "2026-11-19T12:00:00+05:30"); return v }
	w := httptest.NewRecorder()
	router(&Handler{Service: svc}).ServeHTTP(w, httptest.NewRequest("GET", "/v1/delivery", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"arrive_from":"2026-11-25"`) || !strings.Contains(w.Body.String(), `"arrive_by":"2026-12-02"`) {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	// The day counts behind the dates (U2), for the product data search engines read.
	if !strings.Contains(w.Body.String(), `"handling_min":2,"handling_max":4,"transit_min":3,"transit_max":7`) {
		t.Fatalf("day counts: %s", w.Body.String())
	}
}
