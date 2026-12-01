package checkout

import (
	"context"
	"strings"
	"testing"
	"time"
)

// The GST vouchers in the order emails (13c-4): what Rules 50 and 51 ask, only where the order has one.
func TestOrderEmailVouchers(t *testing.T) {
	day := time.Date(2026, 12, 2, 0, 0, 0, 0, time.UTC)
	seller := &Seller{LegalName: "Test Traders LLP", TradeName: "NORAVE", GSTIN: "03ABCDE1234F1Z5", StateCode: "03",
		Address: "1 Test Road, Town 141001", Signatory: "Test Person", SignatoryTitle: "Partner"}
	o := OrderPage{OrderLine: OrderLine{Number: "NRV-1001", Total: 249900}, Subtotal: 249900,
		Lines:   []OrderPiece{{Name: "Ranch Felt Cowboy Hat", Quantity: 1, Total: 249900}},
		Address: &ShipTo{Name: "Asha Rao", State: "Uttar Pradesh", StateCode: "09"},
		Receipt: &Voucher{Number: "RCT-26-27-00001", On: day, Amount: 249900}}
	letter := func(o OrderPage, kind string, s *Seller) Letter {
		w := defaultWordsOf(kind)
		w.Seller = s
		return letterFrom(context.Background(), "a@b.test", o, kind, "", w)
	}

	t.Run("Order confirmed carries the receipt voucher", func(t *testing.T) {
		l := letter(o, MailPaid, seller)
		for _, want := range []string{"Receipt voucher", "RCT-26-27-00001", "2 Dec 2026", "Asha Rao", "₹2,499", "Ranch Felt Cowboy Hat",
			"Nil. Money paid for goods", "Uttar Pradesh (09)", "Test Traders LLP, trading as NORAVE", "03ABCDE1234F1Z5", "Test Person, Partner"} {
			if !strings.Contains(l.HTML, want) || !strings.Contains(l.Text, want) {
				t.Errorf("missing %q", want)
			}
		}
	})

	t.Run("the cancelled email carries the refund voucher against the receipt", func(t *testing.T) {
		c := o
		c.RefundVoucher = &Voucher{Number: "RFD-26-27-00001", On: day, Amount: 249900}
		l := letter(c, MailCancelled, seller)
		for _, want := range []string{"Refund voucher", "RFD-26-27-00001", "Refunded to", "Amount refunded", "Against receipt", "RCT-26-27-00001 of 2 Dec 2026"} {
			if !strings.Contains(l.HTML, want) {
				t.Errorf("missing %q", want)
			}
		}
		if strings.Contains(l.HTML, "Receipt voucher number") {
			t.Error("the refund email is not a receipt")
		}
		if strings.Count(l.HTML, "RFD-26-27-00001") != 1 {
			t.Error("the refund voucher number is said once, in its block")
		}
	})

	t.Run("no seller details: the number stays, the block goes", func(t *testing.T) {
		l := letter(o, MailPaid, nil)
		if !strings.Contains(l.HTML, "RCT-26-27-00001") || strings.Contains(l.HTML, "Receipt voucher") {
			t.Error("the receipt number shows without the block")
		}
	})

	t.Run("no voucher, no block: a test order, and other emails", func(t *testing.T) {
		test := o
		test.Receipt = nil
		if l := letter(test, MailPaid, seller); strings.Contains(l.HTML, "Receipt") {
			t.Error("a test order has no receipt")
		}
		if l := letter(o, MailShipped, seller); strings.Contains(l.HTML, "Receipt voucher") {
			t.Error("only Order confirmed carries the receipt")
		}
	})
}
