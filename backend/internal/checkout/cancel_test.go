package checkout

import (
	"strings"
	"testing"
)

func TestReasonOf(t *testing.T) {
	for _, c := range []struct {
		key, words, want string
		ok               bool
	}{
		{"", "", "", true},
		{"wrong_size", "", "Ordered the wrong size", true},
		{"too_long", "ignored", "It takes too long", true},
		{"drop table", "", "", false},
		{"other", "  The colour is not\nwhat I hoped  ", "The colour is not what I hoped", true},
		{"other", "   ", "", false},                                 // their own words, or no reason at all
		{"other", strings.Repeat("a", MaxReasonWords+1), "", false}, // longer than the box
	} {
		got, ok := reasonOf(c.key, c.words)
		if ok != c.ok || (ok && got != c.want) {
			t.Errorf("reasonOf(%q, %q) = %q %v, want %q %v", c.key, c.words, got, ok, c.want, c.ok)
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
		{"packed", "", false, true},       // until it leaves us (S11b)
		{"packed", "", true, false},
		{"shipped", "", false, false},
		{"cancelled", "processed", false, false},
	} {
		if got := canCancel(c.status, c.refund, c.asked); got != c.want {
			t.Errorf("canCancel(%q, %q, %v) = %v, want %v", c.status, c.refund, c.asked, got, c.want)
		}
	}
}
