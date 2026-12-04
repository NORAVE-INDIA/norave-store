package checkout

import (
	"context"
	"strings"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
)

func withCode() *fakeStore {
	f := newFake()
	f.codes = map[string]codes.Code{"WELCOME10": {ID: "c1", Text: "WELCOME10", Kind: "percent", Value: 1000, AppliesTo: "all", MaxPerPerson: 1}}
	return f
}

// Phase 7, 7b1: the checkout page shows the code's saving, in whole rupees, and a code that gives nothing says why.
func TestStartWithCode(t *testing.T) {
	ctx := context.Background()
	sum, err := newService(withCode()).Start(ctx, "alice", "", " welcome10 ")
	if err != nil {
		t.Fatal(err)
	}
	p := sum.Plan
	// 10% of ₹1,499 is ₹149.90, so ₹149 off: ₹1,350.
	if p.Code != "WELCOME10" || p.DiscountPaise != 14900 || p.TotalPaise != 135000 || p.Lines[0].DiscountPaise != 14900 || p.CodeProblem != "" {
		t.Fatalf("plan = %+v", p)
	}
	for _, typed := range []string{"NOPE1234", "a b", "%%%%"} {
		sum, err := newService(withCode()).Start(ctx, "alice", "", typed)
		if err != nil || sum.Plan.CodeProblem != codes.WordsUnknown || sum.Plan.TotalPaise != 149900 || sum.Plan.Code != "" {
			t.Errorf("%q: %+v, %v", typed, sum.Plan, err)
		}
	}
	if sum, _ := newService(withCode()).Start(ctx, "alice", "", ""); sum.Plan.CodeTried != "" || sum.Plan.DiscountPaise != 0 {
		t.Errorf("no code: %+v", sum.Plan)
	}
}

// 7b2: a code this shopper may not use (used already, a first order only) is said when checkout opens, with the full
// price, so Pay is never the first to say it.
func TestStartCodeNotForThisShopper(t *testing.T) {
	f := withCode()
	f.codeRefused = codes.WordsYoursUsed
	sum, err := newService(f).Start(context.Background(), "alice", "", "WELCOME10")
	p := sum.Plan
	if err != nil || p.Code != "" || p.CodeTried != "WELCOME10" || p.CodeProblem != codes.WordsYoursUsed ||
		p.DiscountPaise != 0 || p.TotalPaise != p.SubtotalPaise || p.Lines[0].DiscountPaise != 0 || p.CodeRef != nil {
		t.Fatalf("plan = %+v, %v", p, err)
	}
}

// Pay charges the total with the code.
func TestPayWithCode(t *testing.T) {
	ctx := context.Background()
	f := withCode()
	req := PayRequest{AddressID: addrID, Key: payKey, Total: 135000, Code: "WELCOME10", Visit: "aaaaaaaa-0000-4000-8000-0000000000aa"}
	if _, err := newService(f).Pay(ctx, "alice", req); err != nil {
		t.Fatal(err)
	}
	// Live says a code was used: the pay step carries it beside the order.
	if n := len(f.steps); n == 0 || !strings.HasPrefix(f.steps[n-1], "pay_start ") || !strings.HasSuffix(f.steps[n-1], " WELCOME10") {
		t.Errorf("steps = %v", f.steps)
	}
	if o := f.orders[payKey]; o.Total != 135000 {
		t.Errorf("order total %d, want ₹1,350", o.Total)
	}
	if len(f.cancelled) != 0 {
		t.Errorf("Pay let checkouts go: %v", f.cancelled)
	}
	// The page showed the full price but the code now applies (or the other way round): the shopper sees the bag again.
	g := withCode()
	req.Total, req.Key = 149900, payKey+"x"
	if _, err := newService(g).Pay(ctx, "alice", req); err == nil || len(g.orders) != 0 {
		t.Errorf("a total without the code's saving went through: %v", err)
	}
}
