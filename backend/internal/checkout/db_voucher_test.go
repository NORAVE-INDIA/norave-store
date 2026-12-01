package checkout

import (
	"context"
	"fmt"
	"regexp"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Receipt and refund vouchers (13c-4) through the store's own login: numbered once per order, a refund voucher only
// against a receipt, none for a test order, and never changed afterwards.
func TestDBVouchers(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	r.shopper(t, "vch", nil)
	customer := r.q(t, r.storeMg, `SELECT id::text FROM commerce.customers WHERE email = $1`, r.tag+"-vch@account.invalid")
	order := func(isTest bool) (id, number string) {
		row := r.q(t, r.storeMg, `INSERT INTO commerce.orders (customer_id, email, status, subtotal_paise, total_paise, is_test, paid_at, pay_engine, pay_mode,
		    ship_name, ship_phone, ship_line1, ship_city, ship_state_code, ship_pincode)
		  VALUES ($1::uuid, $2, 'paid', 149900, 149900, $3, now(), 'simulator', 'test', 'Test Shopper', '+919876543210', '1 Test Road', 'Test City', '07', '110001')
		  RETURNING id::text || ' ' || number`, customer, r.tag+"-vch@account.invalid", isTest)
		_, _ = fmt.Sscan(row, &id, &number)
		return id, number
	}
	realID, realNo := order(false)
	plainID, _ := order(false)
	testID, _ := order(true)
	t.Cleanup(func() {
		// Orders and vouchers are kept; the orders become test orders so they never count as sales or in GST returns.
		_, _ = r.storeMg.Exec(context.Background(), `UPDATE commerce.orders SET is_test = true WHERE id = ANY($1::uuid[])`, []string{realID, plainID})
	})
	q := dbq.New(r.pool)
	issue := func(id, kind string) string {
		n, err := q.IssueVoucher(ctx, dbq.IssueVoucherParams{OrderID: uid(id), Kind: kind, AmountPaise: 149900})
		if err != nil {
			t.Fatalf("issue %s: %v", kind, err)
		}
		return n
	}

	if n := issue(plainID, "refund"); n != "" {
		t.Fatalf("a refund voucher needs a receipt, got %q", n)
	}
	if n := issue(testID, "receipt"); n != "" {
		t.Fatalf("a test order takes no number, got %q", n)
	}
	receipt := issue(realID, "receipt")
	if !regexp.MustCompile(`^RCT-[0-9]{2}-[0-9]{2}-[0-9]{5}$`).MatchString(receipt) {
		t.Fatalf("receipt number %q", receipt)
	}
	if again := issue(realID, "receipt"); again != receipt {
		t.Fatalf("a repeat keeps the number: %q then %q", receipt, again)
	}
	next := issue(plainID, "receipt")
	if next <= receipt {
		t.Fatalf("the series moves on: %q after %q", next, receipt)
	}
	refund := issue(realID, "refund")
	if !regexp.MustCompile(`^RFD-[0-9]{2}-[0-9]{2}-[0-9]{5}$`).MatchString(refund) {
		t.Fatalf("refund voucher number %q", refund)
	}
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.vouchers SET amount_paise = 1 WHERE number = $1`, receipt); err == nil {
		t.Fatal("a voucher is never changed")
	}

	page, err := PGStore{Pool: r.pool}.Order(ctx, realNo, customer, "")
	if err != nil || page.Receipt == nil || page.Receipt.Number != receipt || page.Receipt.Amount != 149900 || page.RefundVoucher == nil || page.RefundVoucher.Number != refund ||
		page.RefundVoucher.Amount != 149900 || page.Address == nil || page.Address.StateCode != "07" {
		t.Fatalf("the order carries its vouchers: %+v %v", page, err)
	}
	if s, err := q.SellerForMail(ctx); err != nil || s.Gstin == nil || *s.Gstin == "" {
		t.Fatalf("seller details for the voucher: %+v %v", s, err)
	}
}
