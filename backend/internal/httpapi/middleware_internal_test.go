package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// A caller cannot get a fresh bucket by changing forwarding headers on the internal route.
func TestInternalRateLimitIgnoresForwardedHeaders(t *testing.T) {
	h := internalRateLimit(2)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) }))
	codes := []int{}
	for i := 0; i < 4; i++ {
		r := httptest.NewRequest(http.MethodPost, "/internal/v1/events", nil)
		r.RemoteAddr = "10.0.0.1:1234"
		r.Header.Set("X-Forwarded-For", "1.2.3."+string(rune('1'+i)))
		r.Header.Set("CF-Connecting-IP", "9.9.9."+string(rune('1'+i)))
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		codes = append(codes, w.Code)
	}
	if codes[0] != 200 || codes[1] != 200 || codes[2] != 429 || codes[3] != 429 {
		t.Fatalf("codes %v", codes)
	}
}
