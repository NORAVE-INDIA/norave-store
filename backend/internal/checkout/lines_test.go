package checkout

import (
	"errors"
	"testing"
	"time"
)

func TestPlanOf(t *testing.T) {
	by := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC)
	ready := BagLine{VariantID: "v1", Name: "Belt", Quantity: 2, SellState: "ready", PricePaise: 149900, Available: 5}
	pre := BagLine{VariantID: "v2", Name: "Boot", Quantity: 1, SellState: "preorder", PricePaise: 299900, BatchID: "b1", BatchNo: 1, DispatchBy: &by, BatchLeft: 3}

	p, err := PlanOf([]BagLine{ready, pre, {VariantID: "v3", SellState: "notify", Quantity: 1, PricePaise: 100}})
	if err != nil {
		t.Fatal(err)
	}
	if len(p.Lines) != 2 || p.LeftOut != 1 || p.TotalPaise != 2*149900+299900 || p.SubtotalPaise != p.TotalPaise {
		t.Fatalf("plan %+v", p)
	}
	if p.Lines[0].Promise != ReadyDispatch || p.Lines[0].Preorder {
		t.Errorf("ready line %+v", p.Lines[0])
	}
	if p.Lines[1].Promise != "Batch 01, leaves us by 12 Dec 2026" || !p.Lines[1].Preorder || p.Lines[1].BatchID != "b1" {
		t.Errorf("pre-order line %+v", p.Lines[1])
	}

	more := ready
	more.Quantity = 6
	if _, err := PlanOf([]BagLine{more}); !errors.Is(err, ErrBagChanged) {
		t.Errorf("more than is left: %v", err)
	}
	full := pre
	full.Quantity = 4
	if _, err := PlanOf([]BagLine{full}); !errors.Is(err, ErrBagChanged) {
		t.Errorf("more than the batch has free: %v", err)
	}
	soldOut := ready
	soldOut.Available = 0
	closed := pre
	closed.SellState = "batch_closed"
	if _, err := PlanOf([]BagLine{soldOut, closed}); !errors.Is(err, ErrEmptyBag) {
		t.Errorf("nothing buyable: %v", err)
	}
	if _, err := PlanOf(nil); !errors.Is(err, ErrEmptyBag) {
		t.Errorf("empty bag: %v", err)
	}
	noDate := pre
	noDate.DispatchBy, noDate.BatchNo = nil, 12
	if p, _ := PlanOf([]BagLine{noDate}); p.Lines[0].Promise != "Batch 12, leaves us once the batch is made" {
		t.Errorf("no date: %q", p.Lines[0].Promise)
	}
}
