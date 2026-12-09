package checkout

import (
	"strings"
	"testing"
)

// The refund of some pieces of a line is their share of what was paid; the last pieces take what is left, so a line
// never gives back more than was paid for it, however it is split.
func TestPieceRefund(t *testing.T) {
	for _, c := range []struct {
		name                 string
		paid                 int64
		bought, q, priorQ    int32
		priorPaise, wantPaid int64
	}{
		{"the whole line", 299800, 2, 2, 0, 0, 299800},
		{"one of two", 299800, 2, 1, 0, 0, 149900},
		{"one of three, odd paise", 100000, 3, 1, 0, 0, 33333},
		{"the last of three takes what is left", 100000, 3, 1, 2, 66666, 33334},
		{"nothing left", 100000, 1, 1, 1, 100000, 0},
		{"no pieces", 100000, 2, 0, 0, 0, 0},
	} {
		if got := pieceRefund(c.paid, c.bought, c.q, c.priorQ, c.priorPaise); got != c.wantPaid {
			t.Errorf("%s: %d, want %d", c.name, got, c.wantPaid)
		}
	}
	// Split three ways, piece by piece, it adds up to the paisa.
	var sum int64
	var pieces int32
	for range 3 {
		got := pieceRefund(100000, 3, 1, pieces, sum)
		sum, pieces = sum+got, pieces+1
	}
	if sum != 100000 {
		t.Fatalf("three refunds add up to %d", sum)
	}
}

func TestPieceSaving(t *testing.T) {
	if got := pieceSaving(30000, 2, 1); got != 15000 {
		t.Fatalf("half of ₹300: %d", got)
	}
	if got := pieceSaving(30100, 2, 1); got != 15000 {
		t.Fatalf("whole rupees only: %d", got)
	}
	if got := pieceSaving(30100, 2, 2); got != 30100 {
		t.Fatalf("the whole line keeps its saving: %d", got)
	}
}

func TestSettleState(t *testing.T) {
	for want, lines := range map[string][]SettleLine{
		"refunded":  {{Outcome: "refund"}, {Outcome: "refund"}},
		"exchanged": {{Outcome: "new_size"}},
		"settled":   {{Outcome: "new_size"}, {Outcome: "refund"}},
	} {
		if got := settleState(lines); got != want {
			t.Errorf("%v: %s, want %s", lines, got, want)
		}
	}
	if got := settleState([]SettleLine{{Outcome: "send_back"}}); got != "settled" {
		t.Errorf("a piece sent back: %s", got)
	}
}

// The settled email tells each piece's outcome in plain words: the refund first, then the new size and the piece
// sent back with the team's reason.
func TestSettledText(t *testing.T) {
	got := settledText(ReturnRequest{ExchangeNumber: "NRV-2080", SendBackReason: "It has been worn, so it cannot be exchanged.", Lines: []ReturnPiece{
		{Name: "Ranch Boot", Size: "M", NewSize: "L", Outcome: "new_size"},
		{Name: "Ranch Belt", Size: "M", Outcome: "refund", RefundPaise: 149900},
		{Name: "Trail Belt", Size: "S", Outcome: "refund", RefundPaise: 100000},
		{Name: "Hat", Size: "58", Outcome: "send_back"},
	}})
	want := []string{
		"₹2,499 for Ranch Belt, M and Trail Belt, S goes back to the way you paid, within 5 to 7 working days.",
		"Your Ranch Boot in size L leaves us soon as order NRV-2080. Its tracking number follows by email.",
		"Your Hat, 58 comes back to you as it reached us. It has been worn, so it cannot be exchanged.",
	}
	if got != strings.Join(want, "\n\n") {
		t.Fatalf("got:\n%s", got)
	}
}
