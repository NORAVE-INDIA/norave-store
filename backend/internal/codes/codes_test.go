package codes

import (
	"math/rand"
	"strconv"
	"testing"
	"time"
)

func rupees(p int64) string { return "₹" + strconv.FormatInt(p/100, 10) }

func pc(product, variant string, unit int64, qty int) Piece {
	return Piece{ProductID: product, VariantID: variant, UnitPaise: unit, Quantity: qty}
}

func sum(xs []int64) (t int64) {
	for _, x := range xs {
		t += x
	}
	return t
}

func TestPercentSavesWholeRupeesPerPiece(t *testing.T) {
	c := Code{Kind: "percent", Value: 1500, AppliesTo: "all"}
	per, total := Savings(c, []Piece{pc("hat", "h7", 249900, 1), pc("belt", "b34", 149900, 2)})
	// 15% of ₹2,499 is ₹374.85, so ₹374; of ₹1,499 is ₹224.85, so ₹224 a piece, ₹448 for two.
	if per[0] != 37400 || per[1] != 44800 || total != 82200 {
		t.Fatalf("per %v total %d", per, total)
	}
}

func TestNeverBelowOneRupee(t *testing.T) {
	per, _ := Savings(Code{Kind: "percent", Value: 9000, AppliesTo: "all"}, []Piece{pc("x", "x1", 150, 3)})
	if per[0] != 0 { // 90% of ₹1.50 is under a rupee: nothing to take while keeping ₹1
		t.Errorf("tiny price saved %d", per[0])
	}
	per, total := Savings(Code{Kind: "flat", Value: 500000, AppliesTo: "all"}, []Piece{pc("w", "w1", 29900, 2)})
	if per[0] != 59600 || total != per[0] { // ₹5,000 off two ₹299 pieces (₹598) leaves ₹1 each
		t.Errorf("flat over the bag saved %v, %d", per, total)
	}
}

func TestFlatComesOffOnceSharedByValue(t *testing.T) {
	c := Code{Kind: "flat", Value: 20000, AppliesTo: "all"}
	lines := []Piece{pc("hat", "h", 300000, 1), pc("belt", "b", 100000, 1)}
	per, total := Savings(c, lines)
	if total != 20000 || per[0] != 15000 || per[1] != 5000 {
		t.Fatalf("₹200 on ₹3,000 and ₹1,000: %v %d", per, total)
	}
	// Uneven shares: the leftover rupee goes to the dearest piece, and the total is exact.
	per, total = Savings(Code{Kind: "flat", Value: 10000, AppliesTo: "all"}, []Piece{pc("a", "a", 100000, 1), pc("b", "b", 100000, 1), pc("c", "c", 100000, 1)})
	if total != 10000 || sum(per) != 10000 || per[0] != 3400 {
		t.Errorf("₹100 over three: %v %d", per, total)
	}
	// Quantity does not multiply a flat code.
	if _, total := Savings(c, []Piece{pc("hat", "h", 300000, 10)}); total != 20000 {
		t.Errorf("ten pieces saved %d", total)
	}
}

func TestChosenCoversOnlyItsPiecesAndSizes(t *testing.T) {
	c := Code{Kind: "percent", Value: 1000, AppliesTo: "chosen", Products: map[string]bool{"hat": true}, Variants: map[string]bool{"b34": true}}
	per, _ := Savings(c, []Piece{pc("hat", "h7", 100000, 1), pc("belt", "b34", 100000, 1), pc("belt", "b36", 100000, 1), pc("boot", "k9", 100000, 1)})
	if per[0] != 10000 || per[1] != 10000 || per[2] != 0 || per[3] != 0 {
		t.Errorf("chosen: %v", per)
	}
}

func TestRefusal(t *testing.T) {
	now := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	later, before := now.Add(time.Hour), now.Add(-time.Hour)
	all := Code{Kind: "percent", Value: 1000, AppliesTo: "all"}
	bag := []Piece{pc("hat", "h", 249900, 1)}
	for _, tc := range []struct {
		name string
		edit func(*Code)
		bag  []Piece
		want string
	}{
		{"applies", func(*Code) {}, bag, ""},
		{"not started reads as unknown", func(c *Code) { c.StartsAt = &later }, bag, WordsUnknown},
		{"ended reads as unknown", func(c *Code) { c.EndsAt = &before }, bag, WordsUnknown},
		{"below the minimum", func(c *Code) { c.MinOrderPaise = 300000 }, bag, "This code is for a bag of ₹3000 or more."},
		{"covers nothing here", func(c *Code) { c.AppliesTo, c.Products = "chosen", map[string]bool{"boot": true} }, bag, WordsNotHere},
	} {
		c := all
		tc.edit(&c)
		if got := Refusal(c, tc.bag, now, rupees); got != tc.want {
			t.Errorf("%s: %q, want %q", tc.name, got, tc.want)
		}
	}
}

func TestClean(t *testing.T) {
	for in, want := range map[string]string{
		" welcome 10 ": "WELCOME10", "summer-sale": "SUMMER-SALE", "abc": "", "-ABCD": "", "ABCD-": "", "AB%CD": "", "Ünï": "",
	} {
		if got := Clean(in); got != want {
			t.Errorf("Clean(%q) = %q, want %q", in, got, want)
		}
	}
}

// TestSavingsHoldOnRandomBags checks the money rules on many random bags (whole rupees, never below ₹1 a piece, the
// lines add up, a flat code takes exactly what it can), with a fixed seed so a failure always repeats.
func TestSavingsHoldOnRandomBags(t *testing.T) {
	r := rand.New(rand.NewSource(1)) //nolint:gosec // a fixed seed for a test, not for anything secret
	for it := 0; it < 200000; it++ {
		var lines []Piece
		for i := 0; i < 1+r.Intn(4); i++ {
			u := int64(r.Intn(300000) + 1)
			if r.Intn(3) == 0 {
				u = int64(r.Intn(40)+1) * 100
			}
			lines = append(lines, Piece{ProductID: "p", VariantID: "v", UnitPaise: u, Quantity: 1 + r.Intn(10)})
		}
		c := Code{Kind: "percent", Value: int64(1+r.Intn(90)) * 100, AppliesTo: "all"}
		if r.Intn(2) == 0 {
			c = Code{Kind: "flat", Value: int64(1+r.Intn(5000)) * 100, AppliesTo: "all"}
		}
		per, total := Savings(c, lines)
		var s, room int64
		for i, p := range per {
			s += p
			room += most(lines[i])
			if p < 0 || p%Rupee != 0 || p > most(lines[i]) {
				t.Fatalf("line %d saves %d on %+v with %+v", i, p, lines[i], c)
			}
		}
		if s != total {
			t.Fatalf("lines %v add to %d, total %d", per, s, total)
		}
		if c.Kind == "flat" && total != min(c.Value, room) {
			t.Fatalf("flat %d took %d of room %d on %+v", c.Value, total, room, lines)
		}
	}
}

// The owner's example (9 Dec 2026): one code with its own saving on each product. Belt ₹1,200 at 10%, Hat ₹2,600 at
// ₹300 off, Jacket ₹3,000 at 15%, Boots ₹6,000 at ₹1,000 off; two hats save ₹300 each; a wallet not on the code saves
// nothing; a size's own saving wins over its product's; rupees off never take a piece below ₹1.
func TestOwnSavingOnEachProduct(t *testing.T) {
	c := Code{AppliesTo: "each", Own: map[string]Saving{
		"belt": {"percent", 1000}, "hat": {"flat", 30000}, "jacket": {"percent", 1500}, "boots": {"flat", 100000}, "b10": {"percent", 2000},
	}}
	lines := []Piece{pc("belt", "b1", 120000, 1), pc("hat", "h1", 260000, 2), pc("jacket", "j1", 300000, 1), pc("boots", "b9", 600000, 1),
		pc("wallet", "w1", 90000, 1), pc("boots", "b10", 600000, 1)}
	per, total := Savings(c, lines)
	want := []int64{12000, 60000, 45000, 100000, 0, 120000}
	for i := range want {
		if per[i] != want[i] {
			t.Errorf("line %d saved %d, want %d", i, per[i], want[i])
		}
	}
	if total != sum(want) {
		t.Errorf("total %d, want %d", total, sum(want))
	}
	if c.Covers(pc("wallet", "w1", 90000, 1)) || !c.Covers(pc("hat", "h2", 260000, 1)) {
		t.Error("covers the wrong pieces")
	}
	// ₹1,000 off a ₹500 piece leaves it at ₹1.
	if per, _ := Savings(c, []Piece{pc("boots", "b9", 50000, 2)}); per[0] != 99800 {
		t.Errorf("rupees off past the price saved %d", per[0])
	}
	// Nothing in the bag on the code: refused with the usual words.
	if _, _, why := Apply(c, []Piece{pc("wallet", "w1", 90000, 1)}, time.Now(), rupees); why != WordsNotHere {
		t.Errorf("a bag without its products: %q", why)
	}
}
