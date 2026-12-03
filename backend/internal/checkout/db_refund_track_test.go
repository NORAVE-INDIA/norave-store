package checkout

import (
	"context"
	"testing"
)

// TestDBRazorpayTracksTheRefund is Razorpay's refund.processed and refund.failed messages on the real query: the
// refund is found by Razorpay's refund id, or (when the message arrives before that id was saved) by its payment's
// refund still waiting; a refund once processed is never taken back by a late "failed".
func TestDBRazorpayTracksTheRefund(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	st := PGStore{Pool: r.pool}
	ready, _ := r.product(t, "ready", 2, 0)

	// paid makes a paid order and answers its order id, payment row id and Razorpay payment id.
	paid := func(name string) (order, payment, provider string) {
		t.Helper()
		tok, addr := r.shopper(t, name, map[string]int{ready: 1})
		w, err := r.service().Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: 149900})
		if err != nil {
			t.Fatal(err)
		}
		provider = "pay_test_" + hexRand(6)
		if res, err := st.MarkPaid(ctx, Capture{ProviderOrderID: w.ProviderOrderID, ProviderPaymentID: provider, AmountPaise: 149900, Currency: "INR"}); err != nil || res.Outcome != OutcomePaid {
			t.Fatalf("mark paid %+v %v", res, err)
		}
		order = r.q(t, r.storeMg, `SELECT id::text FROM commerce.orders WHERE number = $1`, w.OrderNumber)
		payment = r.q(t, r.storeMg, `SELECT id::text FROM commerce.payments WHERE provider_payment_id = $1`, provider)
		return order, payment, provider
	}
	status := func(refund string) string {
		return r.q(t, r.storeMg, `SELECT status FROM commerce.refunds WHERE id = $1::uuid`, refund)
	}

	t.Run("found by Razorpay's refund id: processed, and a late failed never takes it back", func(t *testing.T) {
		order, payment, provider := paid("rt1")
		row, err := st.StartRefund(ctx, order, payment, 149900, "Came back to us: refused", "mc:00000000-0000-4000-8000-000000000000")
		if err != nil || !row.Created || !row.First {
			t.Fatalf("start %+v %v", row, err)
		}
		rfnd := "rfnd_test_" + hexRand(6)
		if err := st.SetRefund(ctx, row.ID, "pending", rfnd); err != nil {
			t.Fatal(err)
		}
		// The order comes back, so its open order page is told (S12g-2b).
		if orders, err := st.SetRefundByProvider(ctx, rfnd, provider, "processed"); err != nil || status(row.ID) != "processed" ||
			len(orders) != 1 || orders[0] != order {
			t.Fatalf("processed: %q %v %v", status(row.ID), orders, err)
		}
		if _, err := st.SetRefundByProvider(ctx, rfnd, provider, "failed"); err != nil || status(row.ID) != "processed" {
			t.Fatalf("a late failed took a processed refund back: %q %v", status(row.ID), err)
		}
	})

	t.Run("a message before the refund id was saved finds the payment's waiting refund, and failed is kept", func(t *testing.T) {
		order, payment, provider := paid("rt2")
		row, err := st.StartRefund(ctx, order, payment, 149900, "Lost by the courier: no scan", "mc:00000000-0000-4000-8000-000000000000")
		if err != nil {
			t.Fatal(err)
		}
		rfnd := "rfnd_test_" + hexRand(6)
		if _, err := st.SetRefundByProvider(ctx, rfnd, provider, "failed"); err != nil || status(row.ID) != "failed" {
			t.Fatalf("failed: %q %v", status(row.ID), err)
		}
		if got := r.q(t, r.storeMg, `SELECT coalesce(provider_refund_id, '') FROM commerce.refunds WHERE id = $1::uuid`, row.ID); got != rfnd {
			t.Fatalf("Razorpay's refund id kept: %q", got)
		}
		// Sent again after it failed: a new refund, not the order's first, so the shopper is not emailed twice.
		again, err := st.StartRefund(ctx, order, payment, 149900, "Lost by the courier: no scan", "mc:00000000-0000-4000-8000-000000000000")
		if err != nil || !again.Created || again.First {
			t.Fatalf("again %+v %v", again, err)
		}
	})
}
