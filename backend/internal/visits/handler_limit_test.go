package visits

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
)

// One network gets eventsPerNetworkMinute batches a minute; the next is refused, and another network is not.
func TestEventsLimitedPerNetwork(t *testing.T) {
	r := chi.NewRouter()
	Routes(r, &Handler{})
	send := func(ip string) int {
		req := httptest.NewRequest(http.MethodPost, "/events", strings.NewReader("not json"))
		req.Header.Set(logging.EdgeClientIPHeader, ip)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w.Code
	}
	for i := range eventsPerNetworkMinute {
		if code := send("203.0.113.7"); code == http.StatusTooManyRequests {
			t.Fatalf("batch %d was refused, want the first %d let through", i+1, eventsPerNetworkMinute)
		}
	}
	if code := send("203.0.113.7"); code != http.StatusTooManyRequests {
		t.Fatalf("one more batch from the same network: got %d, want 429", code)
	}
	if code := send("198.51.100.9"); code == http.StatusTooManyRequests {
		t.Fatal("another network was refused")
	}
}
