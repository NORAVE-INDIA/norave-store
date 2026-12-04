package checkout

import (
	"context"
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

// Pay charges the total with the code, and first lets go of the shopper's own older checkouts with that code.
func TestPayWithCode(t *testing.T) {
	ctx := context.Background()
	f := withCode()
	f.pendingCodes = []string{"older-checkout"}
	req := PayRequest{AddressID: addrID, Key: payKey, Total: 135000, Code: "WELCOME10"}
	if _, err := newService(f).Pay(ctx, "alice", req); err != nil {
		t.Fatal(err)
	}
	if o := f.orders[payKey]; o.Total != 135000 {
		t.Errorf("order total %d, want ₹1,350", o.Total)
	}
	if len(f.cancelled) != 1 || f.cancelled[0] != "older-checkout" {
		t.Errorf("older checkouts let go: %v", f.cancelled)
	}
	// The page showed the full price but the code now applies (or the other way round): the shopper sees the bag again.
	g := withCode()
	req.Total, req.Key = 149900, payKey+"x"
	if _, err := newService(g).Pay(ctx, "alice", req); err == nil || len(g.orders) != 0 {
		t.Errorf("a total without the code's saving went through: %v", err)
	}
}
