package live

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

type rooms struct {
	mu    sync.Mutex
	notes []map[string]string
	auth  []string
}

func (r *rooms) server(t *testing.T) *httptest.Server {
	t.Helper()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		var n map[string]string
		_ = json.NewDecoder(req.Body).Decode(&n)
		r.mu.Lock()
		r.notes = append(r.notes, n)
		r.auth = append(r.auth, req.Header.Get("Authorization"))
		r.mu.Unlock()
	}))
	t.Cleanup(s.Close)
	return s
}

func (r *rooms) wait(t *testing.T, n int) []map[string]string {
	t.Helper()
	for i := 0; i < 100; i++ {
		r.mu.Lock()
		got := append([]map[string]string(nil), r.notes...)
		r.mu.Unlock()
		if len(got) >= n {
			return got
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("want %d notes", n)
	return nil
}

func TestAfterTellsTheRoomOnlyAboutSuccessfulChanges(t *testing.T) {
	r := &rooms{}
	n := New(r.server(t).URL, "s3cret-s3cret-s3cret-s3cret-s3cret")
	h := n.After(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.URL.Path == "/v1/orders/NRV-1/cancel-refused" {
			w.WriteHeader(http.StatusConflict)
		}
	}))
	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/v1/orders/NRV-1"},                 // a read
		{http.MethodPost, "/v1/orders/NRV-1/cancel-refused"}, // refused
		{http.MethodPost, "/v1/bag/lines"},                   // no screen to tell
		{http.MethodPost, "/internal/v1/orders/x/refund"},    // Mission Control tells itself
		{http.MethodPost, "/hooks/v1/razorpay"},              // tells: orders (a payment)
		{http.MethodPost, "/v1/orders/NRV-1/tickets"},        // tells: complaints
		{http.MethodPost, "/v1/orders/NRV-1/cancel"},         // tells: orders
	} {
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(c.method, c.path, nil))
	}
	got := r.wait(t, 3)
	time.Sleep(50 * time.Millisecond)
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(r.notes) != 3 {
		t.Fatalf("want exactly 3 notes, got %v", r.notes)
	}
	topics := map[string]bool{}
	for _, n := range got {
		if n["room"] != "mc" || n["ref"] != "" {
			t.Fatalf("a note carries only the room and topic: %v", n)
		}
		topics[n["topic"]] = true
	}
	for _, want := range []string{"orders", "complaints"} {
		if !topics[want] {
			t.Errorf("missing a %s note: %v", want, got)
		}
	}
	for _, a := range r.auth {
		if a != "Bearer s3cret-s3cret-s3cret-s3cret-s3cret" {
			t.Fatalf("every note carries the secret, got %q", a)
		}
	}
}

func TestNoSettingsNoNotes(t *testing.T) {
	if New("", "x") != nil || New("https://live", "") != nil {
		t.Fatal("a missing setting turns live notes off")
	}
	var n *Notifier
	n.Send(context.Background(), "mc", "orders", "")
	called := false
	n.After(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { called = true })).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/hooks/v1/razorpay", nil))
	if !called {
		t.Fatal("with live notes off, requests still go through")
	}
}

func TestTheAnswerIsSentBeforeTheNote(t *testing.T) {
	slow := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { time.Sleep(300 * time.Millisecond) }))
	t.Cleanup(slow.Close)
	n := New(slow.URL, "s3cret-s3cret-s3cret-s3cret-s3cret")
	rec := httptest.NewRecorder()
	n.After(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok")) })).
		ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/hooks/v1/razorpay", nil))
	if !rec.Flushed || rec.Body.String() != "ok" {
		t.Fatal("the answer must be flushed to the person before the note is sent")
	}
}

func TestOnlyChangesPeopleSeeAreTold(t *testing.T) {
	for path, want := range map[string]string{
		"/hooks/v1/razorpay": "orders", "/hooks/v1/parcels": "orders", "/v1/checkout/confirm": "orders", "/v1/checkout/simulate": "orders",
		"/v1/checkout/pay": "", "/v1/orders/NRV-1/cancel": "orders", "/v1/orders/NRV-1/tickets/t/messages": "complaints", "/v1/questions": "complaints",
		"/internal/v1/orders/x/refund": "", "/v1/bag/lines": "",
	} {
		if got := topicOf(path); got != want {
			t.Errorf("topicOf(%q) = %q, want %q", path, got, want)
		}
	}
}
