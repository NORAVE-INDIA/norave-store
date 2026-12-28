package catalog

import "testing"

// A piece with no price yet (Coming soon) has no place on the price scale: never the cheapest, never in a price span.
func TestPieceWithNoPriceStaysOffThePriceScale(t *testing.T) {
	soon := item{card: Card{Slug: "soon", SellState: SellNotify}, facts: []variantFact{{}}}
	belt := item{card: Card{Slug: "belt", SellState: SellReady, PricePaise: 149900}, facts: []variantFact{{}}}
	if lo, hi, _, _ := spanOf([]item{soon, belt}); lo != 149900 || hi != 149900 {
		t.Errorf("span %d to %d", lo, hi)
	}
	if soon.matches(CollectionQuery{MaxPaise: 200000}) || !belt.matches(CollectionQuery{MaxPaise: 200000}) || !soon.matches(CollectionQuery{}) {
		t.Error("a top price must leave out the piece with no price, and only then")
	}
	for _, by := range []string{SortPriceAsc, SortPriceDesc} {
		if !before(by, keyOf(by, belt), keyOf(by, soon)) {
			t.Errorf("%s: the piece with no price comes last", by)
		}
	}
}
