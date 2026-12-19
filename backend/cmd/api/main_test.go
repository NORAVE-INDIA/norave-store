package main

import (
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

// The sweep must stay quiet when nobody pays or changes an order, or the database never sleeps (18 Dec 2026).
func TestWatchCheckoutAndSweepDue(t *testing.T) {
	ok := http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})
	for _, tc := range []struct {
		method, path string
		marks        bool
	}{
		{http.MethodGet, "/health", false},
		{http.MethodGet, "/v1/site", false},
		{http.MethodGet, "/v1/checkout/", false},
		{http.MethodGet, "/v1/orders/NRV-1001", false},
		{http.MethodPost, "/v1/events", false},
		{http.MethodPost, "/internal/v1/events", false},
		{http.MethodPost, "/v1/checkout/pay", true},
		{http.MethodPost, "/v1/orders/NRV-1001/cancel", true},
		{http.MethodPost, "/internal/v1/orders/abc/refund", true},
	} {
		var last atomic.Int64
		watchCheckout(ok, &last).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(tc.method, tc.path, nil))
		if got := last.Load() != 0; got != tc.marks {
			t.Errorf("%s %s marks = %v, want %v", tc.method, tc.path, got, tc.marks)
		}
	}

	now := time.Now()
	if sweepDue(0, now) {
		t.Error("never a payment: no sweep")
	}
	if !sweepDue(now.Add(-sweepWindow+time.Minute).Unix(), now) {
		t.Error("a payment inside the window: sweep")
	}
	if sweepDue(now.Add(-sweepWindow-time.Minute).Unix(), now) {
		t.Error("a payment past the window: no sweep, the hourly signal has it")
	}
}
