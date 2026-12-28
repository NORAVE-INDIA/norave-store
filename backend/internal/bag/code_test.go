package bag

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
)

// Phase 7, 7b2: the bag takes a code off the pieces that can still be bought, the same way checkout does.
func TestApplyCodeToTheBag(t *testing.T) {
	now := time.Now()
	c := codes.Code{ID: "c1", Text: "WELCOME10", Kind: "percent", Value: 1000, AppliesTo: "all", MaxPerPerson: 1}
	b := Bag{Lines: []Line{
		{ID: "a", ProductID: "hat", VariantID: "h7", PricePaise: 249900, Quantity: 1},
		{ID: "b", ProductID: "belt", VariantID: "b34", PricePaise: 149900, Quantity: 2, Note: NoteGone},
	}, SubtotalPaise: 249900}
	ApplyCode(&b, "WELCOME10", c, true, now)
	if b.Code != "WELCOME10" || b.Lines[0].DiscountPaise != 24900 || b.Lines[1].DiscountPaise != 0 || b.DiscountPaise != 24900 || b.TotalPaise != 225000 {
		t.Fatalf("bag = %+v", b)
	}
	// A code below its minimum is kept (it applies once the bag grows) and says why it gives nothing yet.
	min := c
	min.MinOrderPaise = 300000
	b2 := Bag{Lines: []Line{{ID: "a", ProductID: "hat", PricePaise: 249900, Quantity: 1}}, SubtotalPaise: 249900}
	ApplyCode(&b2, "WELCOME10", min, true, now)
	if !b2.CodeKeep || b2.Code != "" || b2.CodeProblem != "This code is for a bag of ₹3,000 or more." || b2.TotalPaise != 249900 {
		t.Errorf("below the minimum: %+v", b2)
	}
	// An unknown code is not kept.
	b3 := Bag{SubtotalPaise: 100}
	ApplyCode(&b3, "NOPE1234", codes.Code{}, false, now)
	if b3.CodeKeep || b3.CodeProblem != codes.WordsUnknown {
		t.Errorf("unknown: %+v", b3)
	}
}

type fakeCodes struct {
	codes map[string]codes.Code
	sizes []codes.Piece
	tries int
	over  bool
	asked []string // the slugs whose sizes were read
	shown []codes.Code
	// refused is why the account may not use a code, and for whom the shown codes were read.
	refused  string
	askedFor []string
}

func (f *fakeCodes) Offered(_ context.Context, customer string) ([]codes.Code, error) {
	f.askedFor = append(f.askedFor, customer)
	return f.shown, nil
}
func (f *fakeCodes) UseRefused(context.Context, codes.Code, string) (string, error) {
	return f.refused, nil
}

// FindCode acts as codes.Lookup: refused once the day is used, a miss counted as a wrong try.
func (f *fakeCodes) FindCode(_ context.Context, text string) (codes.Code, bool, error) {
	if text == "" {
		return codes.Code{}, false, nil // text that cannot be a code reads nothing
	}
	if f.over {
		return codes.Code{}, false, codes.ErrTooManyTries
	}
	c, ok := f.codes[text]
	if !ok {
		f.tries++
	}
	return c, ok, nil
}
func (f *fakeCodes) PieceSizes(_ context.Context, slug string) ([]codes.Piece, error) {
	f.asked = append(f.asked, slug)
	return f.sizes, nil
}

func tryCodeOn(t *testing.T, f *fakeCodes, code string) (int, Bag) {
	t.Helper()
	r := chi.NewRouter()
	r.Post("/v1/bag/code", (&Handler{Service: &Service{}, Codes: f}).tryCode)
	rec := httptest.NewRecorder()
	// The body exactly as the website sends it: the code, and the visit it adds to every bag request.
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/v1/bag/code", strings.NewReader(`{"code":"`+code+`","visit":""}`)))
	var b Bag
	_ = json.Unmarshal(rec.Body.Bytes(), &b)
	return rec.Code, b
}

// A typed code: known ones are kept, wrong ones are counted towards the network's day, and the day's cap is said in words.
func TestTryCode(t *testing.T) {
	f := &fakeCodes{codes: map[string]codes.Code{"WELCOME10": {ID: "c1", Text: "WELCOME10", Kind: "percent", Value: 1000, AppliesTo: "all"}}}
	if status, b := tryCodeOn(t, f, " welcome10 "); status != 200 || !b.CodeKeep || f.tries != 0 {
		t.Errorf("a good code: %d %+v, tries %d", status, b, f.tries)
	}
	for _, wrong := range []string{"NOPE1234", "a"} {
		if status, b := tryCodeOn(t, f, wrong); status != 200 || b.CodeKeep || b.CodeProblem != codes.WordsUnknown {
			t.Errorf("%q: %d %+v", wrong, status, b)
		}
	}
	// Text that cannot be a code ("a") reads nothing and says so, without spending a try.
	if f.tries != 1 {
		t.Errorf("wrong tries counted %d, want 1", f.tries)
	}
	f.over = true
	if status, _ := tryCodeOn(t, f, "WELCOME10"); status != http.StatusTooManyRequests {
		t.Errorf("over the day's tries = %d", status)
	}
}

func pieceOn(t *testing.T, f *fakeCodes, code string) pieceAnswer {
	t.Helper()
	r := chi.NewRouter()
	r.Get("/v1/bag/code/piece/{slug}", (&Handler{Service: &Service{}, Codes: f}).pieceCode)
	req := httptest.NewRequest(http.MethodGet, "/v1/bag/code/piece/ranch-hat", nil)
	if code != "" {
		req.Header.Set(CodeHeader, code)
	}
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	var a pieceAnswer
	_ = json.Unmarshal(rec.Body.Bytes(), &a)
	return a
}

// The product page: each size the code covers gets its price with the code, whole rupees; others are left out.
func TestPieceCode(t *testing.T) {
	chosen := codes.Code{ID: "c2", Text: "HATS500", Kind: "flat", Value: 50000, AppliesTo: "chosen", MinOrderPaise: 300000,
		Products: map[string]bool{}, Variants: map[string]bool{"h7": true}}
	f := &fakeCodes{
		codes: map[string]codes.Code{"WELCOME10": {ID: "c1", Text: "WELCOME10", Kind: "percent", Value: 1000, AppliesTo: "all"}, "HATS500": chosen},
		sizes: []codes.Piece{{ProductID: "hat", VariantID: "h7", UnitPaise: 249900, Quantity: 1}, {ProductID: "hat", VariantID: "h8", UnitPaise: 259900, Quantity: 1}},
	}
	if a := pieceOn(t, f, "welcome10"); a.Code != "WELCOME10" || a.Prices["h7"] != 225000 || a.Prices["h8"] != 234000 {
		t.Errorf("percent: %+v", a)
	}
	if a := pieceOn(t, f, "HATS500"); a.Code != "HATS500" || a.Prices["h7"] != 199900 || len(a.Prices) != 1 || a.MinOrderPaise != 300000 {
		t.Errorf("chosen size, with a minimum: %+v", a)
	}
	// No code reads nothing; a wrong one is counted and says nothing; the day used up says nothing either.
	if a := pieceOn(t, f, ""); a.Code != "" || len(a.Prices) != 0 || f.tries != 0 {
		t.Errorf("no code: %+v", a)
	}
	if a := pieceOn(t, f, "WELCOME10"); !a.Known {
		t.Errorf("a real code reads as unknown: %+v", a)
	}
	// A wrong kept code is said to be unknown, so the website forgets it and it stops counting.
	if a := pieceOn(t, f, "NOPE1234"); a.Known || a.Code != "" || len(a.Prices) != 0 || f.tries != 1 {
		t.Errorf("wrong code: %+v, tries %d", a, f.tries)
	}
	f.over = true
	if a := pieceOn(t, f, "WELCOME10"); a.Code != "" || len(a.Prices) != 0 || !a.Known {
		t.Errorf("over the day: %+v", a)
	}
}

// A code kept in the browser's cookie counts like a typed one: the cookie can be set to anything, so the bag never
// becomes a way round the day's 30 wrong tries.
func TestKeptCodeCountsWrongTries(t *testing.T) {
	f := &fakeCodes{codes: map[string]codes.Code{}}
	h := &Handler{Codes: f}
	for _, kept := range []string{"GUESS001", "a"} {
		req := httptest.NewRequest(http.MethodGet, "/v1/bag", nil)
		req.Header.Set(CodeHeader, kept)
		if b := h.withCode(req, Bag{SubtotalPaise: 100}); b.Code != "" || b.CodeProblem != codes.WordsUnknown || b.TotalPaise != 100 {
			t.Errorf("%q: %+v", kept, b)
		}
	}
	if f.tries != 1 {
		t.Errorf("wrong kept codes counted %d, want 1", f.tries)
	}
	// A network over its day: a kept code is not read, says why, and stays kept (it may be a real one).
	f.over = true
	req := httptest.NewRequest(http.MethodGet, "/v1/bag", nil)
	req.Header.Set(CodeHeader, "WELCOME10")
	if b := h.withCode(req, Bag{SubtotalPaise: 100}); b.CodeProblem != codes.WordsTooMany || !b.CodeKeep || b.CodeTried != "WELCOME10" || b.TotalPaise != 100 {
		t.Errorf("over the day: %+v", b)
	}
}

func percentOff(text string, bp, min int64) codes.Code {
	return codes.Code{ID: text, Text: text, Kind: "percent", Value: bp, AppliesTo: "all", MinOrderPaise: min, MaxPerPerson: 1}
}

// The codes the bag shows by itself: several for the same shopper are ranked by what each saves on this bag, one an
// order takes is never joined by a lesser one, and one just short of its minimum says how much more it needs.
func TestOffersForABag(t *testing.T) {
	now := time.Now()
	bag := Bag{Count: 1, SubtotalPaise: 249900, Lines: []Line{{ID: "a", ProductID: "hat", VariantID: "h7", PricePaise: 249900, Quantity: 1}}}
	flat := codes.Code{ID: "f", Text: "FLAT300", Kind: "flat", Value: 30000, AppliesTo: "all"}
	belts := codes.Code{ID: "b", Text: "BELTS50", Kind: "percent", Value: 5000, AppliesTo: "chosen", Products: map[string]bool{"belt": true}}
	first := percentOff("WELCOME10", 1000, 0)
	first.FirstOrderOnly = true
	list := []codes.Code{first, percentOff("FIVE5", 500, 0), flat, belts, percentOff("NEAR20", 2000, 300000), percentOff("FAR20", 2000, 900000)}

	got := offersFor(bag, list, now)
	want := []Offer{{Code: "FLAT300", SavesPaise: 30000}, {Code: "WELCOME10", SavesPaise: 24900, FirstOrder: true}, {Code: "FIVE5", SavesPaise: 12400}}
	if !slices.Equal(got, want) {
		t.Errorf("three that work = %+v", got)
	}
	if got := offersFor(bag, list[4:], now); !slices.Equal(got, []Offer{{Code: "NEAR20", ShortPaise: 50100}}) {
		t.Errorf("near and far of a minimum = %+v", got)
	}
	// With WELCOME10 in use only the code that saves more is worth a swap.
	used := bag
	used.Lines = slices.Clone(bag.Lines)
	ApplyCode(&used, "WELCOME10", first, true, now)
	if got := offersFor(used, list, now); !slices.Equal(got, []Offer{{Code: "FLAT300", SavesPaise: 30000}}) {
		t.Errorf("with a code in use = %+v", got)
	}
	// A code tried whose own line says it needs a bigger bag is not said twice.
	tried := bag
	ApplyCode(&tried, "NEAR20", list[4], true, now)
	if got := offersFor(tried, list[4:], now); len(got) != 0 {
		t.Errorf("a tried code again = %+v", got)
	}
	if got := offersFor(Bag{}, list, now); got != nil {
		t.Errorf("an empty bag = %+v", got)
	}
}

// A signed in shopper hears in the bag, not first at checkout, that a code is not theirs to use; a guest is not asked.
func TestBagSaysACodeIsUsed(t *testing.T) {
	f := &fakeCodes{codes: map[string]codes.Code{"WELCOME10": percentOff("WELCOME10", 1000, 0)}, refused: codes.WordsFirstOnly}
	h := &Handler{Codes: f}
	ask := func(customer string) Bag {
		req := httptest.NewRequest(http.MethodGet, "/v1/bag", nil)
		req.Header.Set(CodeHeader, "WELCOME10")
		return h.withCode(req, Bag{customer: customer, Count: 1, SubtotalPaise: 249900, Lines: []Line{{ID: "a", PricePaise: 249900, Quantity: 1}}})
	}
	if b := ask("c1"); b.CodeProblem != codes.WordsFirstOnly || b.CodeKeep || b.TotalPaise != 249900 || b.Code != "" {
		t.Errorf("signed in: %+v", b)
	}
	f.refused = codes.WordsUsedUp
	if b := ask("c1"); b.CodeProblem != codes.WordsUsedUp || !b.CodeKeep {
		t.Errorf("used up for now, so kept: %+v", b)
	}
	if b := ask(""); b.Code != "WELCOME10" || b.TotalPaise != 225000 {
		t.Errorf("a guest: %+v", b)
	}
	if !slices.Equal(f.askedFor, []string{"c1", "c1", ""}) {
		t.Errorf("shown codes read for %q", f.askedFor)
	}
}

// With no code of their own the product page says the best code the bag would show for this piece alone.
func TestPieceCodeOffered(t *testing.T) {
	first := percentOff("WELCOME10", 1000, 0)
	first.FirstOrderOnly = true
	f := &fakeCodes{
		codes: map[string]codes.Code{"MINE5": percentOff("MINE5", 500, 0)},
		shown: []codes.Code{percentOff("FIVE5", 500, 0), first, percentOff("BIG50", 5000, 900000)},
		sizes: []codes.Piece{{ProductID: "hat", VariantID: "h7", UnitPaise: 249900, Quantity: 1}},
	}
	if a := pieceOn(t, f, ""); a.Code != "WELCOME10" || !a.Offered || !a.FirstOrder || a.Prices["h7"] != 225000 || a.Known {
		t.Errorf("no code held: %+v", a)
	}
	if a := pieceOn(t, f, "MINE5"); a.Code != "MINE5" || a.Offered {
		t.Errorf("a held code comes first: %+v", a)
	}
}
