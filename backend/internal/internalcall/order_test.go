package internalcall

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

// A signed order notice from Mission Control asks for the shopper's email once; the same notice sent again (a retry
// of the outbox) never sends a second one, and other notices never ask for one.
func TestOrderNoticeSendsTheEmailOnce(t *testing.T) {
	const orderID, other = "018f0000-0000-7000-8000-0000000000bb", "018f0000-0000-7000-8000-000000000002"
	shipped := `{"event_id":"` + vectorEventID + `","event":"order.shipped","entity":"order","entity_id":"` + orderID + `","entity_version":3,"tags":["orders"]}`
	r := &rig{store: newMemStore(), keys: vectorKeys(t), now: time.Unix(vectorNow, 0)}
	var calls []string
	h := &Handler{Keys: r.keys, Store: r.store, Now: func() time.Time { return r.now },
		Order: func(_ context.Context, event, id string) { calls = append(calls, event+" "+id) }}
	router := chi.NewRouter()
	router.Route("/internal/v1", func(cr chi.Router) { Routes(cr, h) })
	r.srv = router

	wantStatus(t, r.send(call{body: shipped, nonce: "AAAAAAAAAAAAAAAAAAAAAA"}), 200, `"duplicate":false`)
	wantStatus(t, r.send(call{body: shipped, nonce: "BBBBBBBBBBBBBBBBBBBBBB"}), 200, `"duplicate":true`)
	if len(calls) != 1 || calls[0] != "order.shipped "+orderID {
		t.Fatalf("email asked for %v, want once for order.shipped %s", calls, orderID)
	}
	wantStatus(t, r.send(call{body: strings.Replace(vectorBody, vectorEventID, other, 1), nonce: "CCCCCCCCCCCCCCCCCCCCCC", eventID: other}), 200, `"received":true`)
	if len(calls) != 1 {
		t.Fatalf("a product notice asked for an order email: %v", calls)
	}
}
