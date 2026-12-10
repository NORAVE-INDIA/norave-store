package visits

import (
	"encoding/json"
	"testing"
	"time"
)

func TestSearchDropsPersonalText(t *testing.T) {
	cases := []struct {
		q     string
		keepQ bool
	}{
		{"brown cowboy hat", true},
		{"size 9 boots", true},
		{"me@example.com", false},
		{"98765 43210", false},
		{"+91 9876543", false},
		{"123456", true},
		{"call 9876543210 please", false},
		{"98 76 54 32 10", false},
		{"boots between 2000 and 4000", true},
		{"black belt under 3000 or over 10000", true},
		{"uk 9 10 11 boots", true},
	}
	for _, c := range cases {
		evs := CleanEvents([]RawEvent{{Name: "search", Path: "/search", Props: map[string]any{"q": c.q, "results": float64(3)}}}, time.Now())
		if len(evs) != 1 {
			t.Fatalf("%q: event dropped", c.q)
		}
		var p map[string]any
		if err := json.Unmarshal(evs[0].Props, &p); err != nil {
			t.Fatal(err)
		}
		if _, has := p["q"]; has != c.keepQ {
			t.Errorf("%q: q kept = %v, want %v", c.q, has, c.keepQ)
		}
		if p["results"] != float64(3) {
			t.Errorf("%q: results lost", c.q)
		}
	}
}
