package parcels

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

// A fake Shiprocket for the arrival days (5a4): pin codes starting with 9 have no courier in a 200 answer, 8 in a 404
// with Shiprocket's words, 7 fail, 6 have a courier with no days; every other pin code has Shiprocket's pick at 3 days and a quicker courier at 1.
func fakeCouriers(t *testing.T) (*Service, func() int) {
	t.Helper()
	var mu sync.Mutex
	asked := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var out any
		switch r.URL.Path {
		case "/auth/login":
			out = map[string]any{"token": "t"}
		case "/settings/company/pickup":
			out = map[string]any{"data": map[string]any{"shipping_address": []any{
				map[string]any{"pin_code": "141001", "is_primary_location": 0},
				map[string]any{"pin_code": 110001, "is_primary_location": 1},
			}}}
		case "/courier/serviceability/":
			mu.Lock()
			asked++
			mu.Unlock()
			q := r.URL.Query()
			if q.Get("pickup_postcode") != "110001" || q.Get("cod") != "0" {
				t.Errorf("asked %s", r.URL.RawQuery)
			}
			to := q.Get("delivery_postcode")
			switch {
			case strings.HasPrefix(to, "9"):
				out = map[string]any{"status": 404, "message": "Delivery postcode not serviceable"}
			case strings.HasPrefix(to, "8"):
				w.WriteHeader(http.StatusNotFound)
				out = map[string]any{"message": "Delivery postcode not serviceable"}
			case strings.HasPrefix(to, "6"):
				out = map[string]any{"status": 200, "data": map[string]any{"available_courier_companies": []any{map[string]any{"courier_company_id": 12}}}}
			case strings.HasPrefix(to, "7"):
				w.WriteHeader(http.StatusInternalServerError)
				out = map[string]any{}
			default:
				out = map[string]any{"status": 200, "data": map[string]any{"recommended_courier_company_id": 43, "available_courier_companies": []any{
					map[string]any{"courier_company_id": 12, "estimated_delivery_days": "1"},
					map[string]any{"courier_company_id": 43, "estimated_delivery_days": "3-4"},
				}}}
			}
		default:
			w.WriteHeader(http.StatusNotFound)
			out = map[string]any{"message": "404 Not Found"}
		}
		_ = json.NewEncoder(w).Encode(out)
	}))
	t.Cleanup(srv.Close)
	s := &Service{Base: srv.URL, StandIn: true}
	return s, func() int { mu.Lock(); defer mu.Unlock(); return asked }
}

func TestCourierDays(t *testing.T) {
	s, asked := fakeCouriers(t)
	ctx := context.Background()
	for _, c := range []struct {
		pin  string
		want Reach
	}{
		{"110005", Reach{Reaches: true, Days: 3}}, // Shiprocket's pick, never the quicker courier
		{"900001", Reach{}},                       // no courier, said in a 200 answer
		{"800001", Reach{}},                       // no courier, said in a 404 with Shiprocket's words
		{"600001", Reach{Reaches: true}},          // a courier, but no days to promise
	} {
		got, err := s.CourierDays(ctx, c.pin)
		if err != nil || got != c.want {
			t.Errorf("%s = %+v, %v; want %+v", c.pin, got, err, c.want)
		}
	}
	if _, err := s.CourierDays(ctx, "700001"); err == nil {
		t.Error("Shiprocket failing is not an error")
	}
	before := asked()
	if r, _ := s.CourierDays(ctx, "110005"); !r.Reaches || asked() != before {
		t.Error("a pin code asked again went back to Shiprocket")
	}
	if _, _ = s.CourierDays(ctx, "700001"); asked() != before+1 {
		t.Error("a failure was kept instead of asked again")
	}
}

func TestCourierDaysNotSetUp(t *testing.T) {
	if _, err := (&Service{}).CourierDays(context.Background(), "110005"); !errors.Is(err, ErrNotSetUp) {
		t.Errorf("err = %v, want ErrNotSetUp", err)
	}
}

func TestDigitsOf(t *testing.T) {
	for raw, want := range map[string]string{`"4"`: "4", `4`: "4", `"3-4"`: "3", `"4.5"`: "4", `110001`: "110001", `""`: "", `null`: ""} {
		if got := digitsOf(json.RawMessage(raw)); got != want {
			t.Errorf("digitsOf(%s) = %q, want %q", raw, got, want)
		}
	}
}
