package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

type fakeDB struct{ err error }

func (f fakeDB) Ping(context.Context) error { return f.err }

type echoBody struct {
	Email string `json:"email" validate:"required,email"`
	Qty   int    `json:"qty" validate:"min=1,max=10"`
}

func newTestRouter(db Pinger, perMin int) http.Handler {
	return NewRouter(Deps{
		Env: "production", Version: "test", CORSOrigins: []string{"https://norave.in"},
		RateLimitPerMin: perMin, RequestTimeout: time.Second, DB: db, Started: time.Now(),
		Mount: func(r chi.Router) {
			r.Post("/echo", func(w http.ResponseWriter, r *http.Request) {
				var b echoBody
				if !Decode(w, r, &b) {
					return
				}
				JSON(w, http.StatusOK, b)
			})
			r.Get("/boom", func(http.ResponseWriter, *http.Request) { panic("boom") })
		},
	})
}

func do(h http.Handler, method, path, body string, hdr map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestHealthAndReadiness(t *testing.T) {
	cases := []struct {
		name string
		db   Pinger
		path string
		want int
		body string
	}{
		{"live without db", nil, "/health", 200, `"status":"ok"`},
		{"live answers HEAD", nil, "HEAD /health", 200, ``},
		{"ready without db", nil, "/ready", 503, `"not_configured"`},
		{"ready db down", fakeDB{errors.New("down")}, "/ready", 503, `"unreachable"`},
		{"ready db up", fakeDB{}, "/ready", 200, `"ready"`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			method, path := "GET", tc.path
			if m, p, ok := strings.Cut(tc.path, " "); ok {
				method, path = m, p
			}
			rec := do(newTestRouter(tc.db, 100), method, path, "", nil)
			if rec.Code != tc.want || !strings.Contains(rec.Body.String(), tc.body) {
				t.Fatalf("got %d %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestSecurityHeadersAndRequestID(t *testing.T) {
	rec := do(newTestRouter(nil, 100), "GET", "/health", "", nil)
	for k, want := range map[string]string{
		"X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
		"Cache-Control": "no-store", "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
	} {
		if got := rec.Header().Get(k); got != want {
			t.Errorf("%s = %q, want %q", k, got, want)
		}
	}
	if rec.Header().Get("X-Request-ID") == "" {
		t.Error("missing X-Request-ID")
	}
}

func TestDecodeValidation(t *testing.T) {
	h := newTestRouter(nil, 100)
	cases := []struct {
		name, body string
		want       int
		code       string
	}{
		{"ok", `{"email":"a@b.in","qty":2}`, 200, ""},
		{"empty", ``, 400, "BODY_REQUIRED"},
		{"bad json", `{"email":`, 400, "BAD_JSON"},
		{"unknown field", `{"email":"a@b.in","qty":2,"admin":true}`, 400, "BAD_JSON"},
		{"trailing data", `{"email":"a@b.in","qty":2}{}`, 400, "BAD_JSON"},
		{"invalid", `{"email":"nope","qty":0}`, 422, "VALIDATION"},
		{"too big", `{"email":"` + strings.Repeat("a", MaxBodyBytes) + `"}`, 413, "BODY_TOO_LARGE"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := do(h, "POST", "/v1/echo", tc.body, map[string]string{"Content-Type": "application/json"})
			if rec.Code != tc.want || (tc.code != "" && !strings.Contains(rec.Body.String(), `"code":"`+tc.code+`"`)) {
				t.Fatalf("got %d %s", rec.Code, rec.Body.String())
			}
		})
	}
	rec := do(h, "POST", "/v1/echo", `{"email":"nope","qty":0}`, nil)
	if !strings.Contains(rec.Body.String(), `"email":"Enter a valid email address."`) {
		t.Errorf("field messages should use json names: %s", rec.Body.String())
	}
}

func TestNotFoundMethodAndPanicUseEnvelope(t *testing.T) {
	h := newTestRouter(nil, 100)
	if rec := do(h, "GET", "/v1/nothing", "", nil); rec.Code != 404 || !strings.Contains(rec.Body.String(), `"NOT_FOUND"`) {
		t.Errorf("404: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(h, "DELETE", "/health", "", nil); rec.Code != 405 || !strings.Contains(rec.Body.String(), `"METHOD_NOT_ALLOWED"`) {
		t.Errorf("405: %d %s", rec.Code, rec.Body.String())
	}
	rec := do(h, "GET", "/v1/boom", "", nil)
	if rec.Code != 500 || !strings.Contains(rec.Body.String(), `"INTERNAL"`) || strings.Contains(rec.Body.String(), "boom") {
		t.Errorf("panic: %d %s", rec.Code, rec.Body.String())
	}
}

func TestRateLimitAnswers429ButHealthIsExempt(t *testing.T) {
	h := newTestRouter(nil, 2)
	hdr := map[string]string{"CF-Connecting-IP": "9.9.9.9"}
	for range 2 {
		do(h, "GET", "/v1/nothing", "", hdr)
	}
	rec := do(h, "GET", "/v1/nothing", "", hdr)
	if rec.Code != 429 || rec.Header().Get("Retry-After") == "" || !strings.Contains(rec.Body.String(), `"RATE_LIMITED"`) {
		t.Fatalf("want 429 with Retry-After, got %d %v %s", rec.Code, rec.Header(), rec.Body.String())
	}
	if rec := do(h, "GET", "/health", "", hdr); rec.Code != 200 {
		t.Fatalf("health must not be rate limited, got %d", rec.Code)
	}
	if rec := do(h, "GET", "/v1/nothing", "", map[string]string{"CF-Connecting-IP": "8.8.8.8"}); rec.Code == 429 {
		t.Fatal("limit must be per IP")
	}
}

func TestCORSAllowsOnlyConfiguredOrigin(t *testing.T) {
	h := newTestRouter(nil, 100)
	pre := map[string]string{"Origin": "https://norave.in", "Access-Control-Request-Method": "POST"}
	if rec := do(h, "OPTIONS", "/v1/echo", "", pre); rec.Header().Get("Access-Control-Allow-Origin") != "https://norave.in" {
		t.Errorf("allowed origin refused: %v", rec.Header())
	}
	pre["Origin"] = "https://evil.example"
	if rec := do(h, "OPTIONS", "/v1/echo", "", pre); rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Errorf("other origin allowed: %v", rec.Header())
	}
}

func TestOriginLockRefusesDirectTraffic(t *testing.T) {
	secret := strings.Repeat("s", 40)
	h := NewRouter(Deps{Env: "staging", RequestTimeout: time.Second, RateLimitPerMin: 100, Started: time.Now(), OriginSecret: secret})
	cases := []struct {
		name string
		hdr  map[string]string
		want int
	}{
		{"no header", nil, http.StatusForbidden},
		{"wrong secret", map[string]string{OriginHeader: "nope"}, http.StatusForbidden},
		{"secret with extra", map[string]string{OriginHeader: secret + "x"}, http.StatusForbidden},
		{"right secret", map[string]string{OriginHeader: secret}, http.StatusOK},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := do(h, "GET", "/health", "", tc.hdr)
			if rec.Code != tc.want {
				t.Fatalf("got %d %s", rec.Code, rec.Body.String())
			}
			if tc.want == http.StatusForbidden && !strings.Contains(rec.Body.String(), `"DIRECT_ACCESS_REFUSED"`) {
				t.Fatalf("want envelope, got %s", rec.Body.String())
			}
		})
	}
}

func TestOriginLockOffWhenNoSecret(t *testing.T) {
	if rec := do(newTestRouter(nil, 100), "GET", "/health", "", nil); rec.Code != http.StatusOK {
		t.Fatalf("got %d", rec.Code)
	}
}

func TestInternalRoutesHaveTheirOwnRateLimitAndSkipTheOriginLock(t *testing.T) {
	secret := strings.Repeat("s", 40)
	h := NewRouter(Deps{
		Env: "staging", RequestTimeout: time.Second, RateLimitPerMin: 1000, Started: time.Now(), OriginSecret: secret,
		MountInternal: func(r chi.Router) {
			r.Post("/events", func(w http.ResponseWriter, r *http.Request) { JSON(w, http.StatusOK, map[string]bool{"ok": true}) })
		},
	})
	hdr := map[string]string{OriginHeader: secret, "X-Forwarded-For": "203.0.113.9"}
	// Mission Control calls the store directly, so internal calls skip the origin lock; the HMAC check guards them.
	if rec := do(h, "POST", "/internal/v1/events", "{}", map[string]string{"X-Forwarded-For": "203.0.113.8"}); rec.Code != http.StatusOK {
		t.Fatalf("internal call without the origin header: got %d", rec.Code)
	}
	// Everything else still needs it, including a look alike path.
	for _, p := range []string{"/v1/products", "/internal/v2/events", "/internalx/v1/events"} {
		if rec := do(h, "GET", p, "", nil); rec.Code != http.StatusForbidden {
			t.Fatalf("%s without the origin header: got %d", p, rec.Code)
		}
	}
	if rec := do(h, "GET", "/internal/v1/events", "", hdr); rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET: got %d", rec.Code)
	}
	var limited int
	for i := 0; i < internalRatePerMin+5; i++ {
		if do(h, "POST", "/internal/v1/events", "{}", hdr).Code == http.StatusTooManyRequests {
			limited++
		}
	}
	if limited == 0 {
		t.Fatal("the internal bucket never limited, despite 1000 per minute on the shopper bucket")
	}
}

func TestWebsiteServerHasItsOwnAllowance(t *testing.T) {
	h := newTestRouter(nil, 2)
	shopper := map[string]string{"X-Norave-Client-IP": "9.9.9.9"}
	for range 2 {
		do(h, "GET", "/v1/nothing", "", shopper)
	}
	if rec := do(h, "GET", "/v1/nothing", "", shopper); rec.Code != 429 {
		t.Fatalf("shopper over the limit got %d", rec.Code)
	}
	// The website server (no shopper address) is not held up by that shopper, and gets far more than one shopper.
	for i := range 2 * websiteServerFactor {
		if rec := do(h, "GET", "/v1/nothing", "", nil); rec.Code == 429 {
			t.Fatalf("website server limited after %d calls", i)
		}
	}
	if rec := do(h, "GET", "/v1/nothing", "", nil); rec.Code != 429 {
		t.Fatalf("website server allowance has no end, got %d", rec.Code)
	}
	// A shopper on another address in the same IPv6 /64 shares that network's allowance.
	v6 := func(ip string) map[string]string { return map[string]string{"X-Norave-Client-IP": ip} }
	do(h, "GET", "/v1/nothing", "", v6("2001:db8:1:2::1"))
	do(h, "GET", "/v1/nothing", "", v6("2001:db8:1:2::2"))
	if rec := do(h, "GET", "/v1/nothing", "", v6("2001:db8:1:2::3")); rec.Code != 429 {
		t.Fatalf("a new address in the same /64 got a fresh allowance: %d", rec.Code)
	}
}
