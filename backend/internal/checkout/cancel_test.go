package checkout

import "testing"

func TestReasonOf(t *testing.T) {
	for _, c := range []struct {
		key, want string
		ok        bool
	}{
		{"", "", true},
		{"wrong_size", "Ordered the wrong size", true},
		{"too_long", "It takes too long", true},
		{"drop table", "", false},
	} {
		got, ok := reasonOf(c.key)
		if ok != c.ok || got != c.want {
			t.Errorf("reasonOf(%q) = %q %v, want %q %v", c.key, got, ok, c.want, c.ok)
		}
	}
}

func TestAcceptNote(t *testing.T) {
	if got := acceptNote(""); got != "Cancelled at the shopper's request, accepted after 24 hours" {
		t.Errorf("no reason: %q", got)
	}
	if got := acceptNote("Found it elsewhere"); got != "Cancelled at the shopper's request, accepted after 24 hours: Found it elsewhere" {
		t.Errorf("with reason: %q", got)
	}
}

func TestCanCancel(t *testing.T) {
	for _, c := range []struct {
		status, refund string
		asked          bool
		want           bool
	}{
		{"paid", "", false, true},
		{"paid", "", true, false},         // already asked: Keep my order instead
		{"paid", "pending", false, false}, // a refund already on its way
		{"packed", "", false, false},      // Help with this order takes over
		{"shipped", "", false, false},
		{"cancelled", "processed", false, false},
	} {
		if got := canCancel(c.status, c.refund, c.asked); got != c.want {
			t.Errorf("canCancel(%q, %q, %v) = %v, want %v", c.status, c.refund, c.asked, got, c.want)
		}
	}
}
