package bag

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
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
	tries int
	over  bool
}

func (f *fakeCodes) FindCode(_ context.Context, text string) (codes.Code, bool, error) {
	c, ok := f.codes[text]
	return c, ok, nil
}
func (f *fakeCodes) TooManyTries(context.Context, string) (bool, error) { return f.over, nil }
func (f *fakeCodes) NoteWrongTry(context.Context, string) error         { f.tries++; return nil }

func tryCodeOn(t *testing.T, f *fakeCodes, code string) (int, Bag) {
	t.Helper()
	r := chi.NewRouter()
	r.Post("/v1/bag/code", (&Handler{Service: &Service{}, Codes: f}).tryCode)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/v1/bag/code", strings.NewReader(`{"code":"`+code+`"}`)))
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
	if f.tries != 2 {
		t.Errorf("wrong tries counted %d, want 2", f.tries)
	}
	f.over = true
	if status, _ := tryCodeOn(t, f, "WELCOME10"); status != http.StatusTooManyRequests {
		t.Errorf("over the day's tries = %d", status)
	}
}
