package checkout

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"testing"
)

// Download invoice and the On its way email (13c-3) give an order's tax invoice only to the shopper who placed it,
// never for a test order. The invoice is made here as Mission Control would issue it, so the store's own queries are
// checked against the real view.
func TestDBInvoiceOnlyForItsOwner(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	r.shopper(t, "inv-a", nil)
	r.shopper(t, "inv-b", nil)
	customer := func(name string) string {
		return r.q(t, r.storeMg, `SELECT id::text FROM commerce.customers WHERE email = $1`, r.tag+"-"+name+"@account.invalid")
	}
	a, b := customer("inv-a"), customer("inv-b")
	order := func(isTest bool) (id, number string) {
		row := r.q(t, r.storeMg, `INSERT INTO commerce.orders (customer_id, email, status, subtotal_paise, total_paise, is_test, paid_at, pay_engine, pay_mode,
		    ship_name, ship_phone, ship_line1, ship_city, ship_state_code, ship_pincode)
		  VALUES ($1::uuid, $2, 'packed', 149900, 149900, $3, now(), 'simulator', 'test', 'Test Shopper', '+919876543210', '1 Test Road', 'Test City', '07', '110001')
		  RETURNING id::text || ' ' || number`, a, r.tag+"-inv-a@account.invalid", isTest)
		_, _ = fmt.Sscan(row, &id, &number)
		return id, number
	}
	realID, realNo := order(false)
	testID, testNo := order(true)
	t.Cleanup(func() {
		// Orders are kept; this one is marked a test order so it never counts as a sale.
		_, _ = r.storeMg.Exec(context.Background(), `UPDATE commerce.orders SET is_test = true WHERE id = $1::uuid`, realID)
	})

	// An issued invoice and its shopper's copy for each order, written the way Mission Control's packing does.
	pdf := []byte("%PDF-1.4 test invoice")
	issue := func(orderNo string) string {
		seq := 10000 + rand.IntN(89999) //nolint:gosec // a test number, not a secret
		number := fmt.Sprintf("QAT/99-00/%05d", seq)
		id := r.q(t, r.catalog, `INSERT INTO finance.invoices (status, source, reference, number, prefix, fy, seq, invoice_date, buyer_name, bill_state,
		    place_of_supply, seller_profile_id, seller, issued_at, created_by_name, updated_by_name)
		  SELECT 'issued', 'order', $1, $2, 'QAT', '99-00', $3, current_date, 'Test Shopper', '07', '07', p.id, '{}', now(), $4, $4
		  FROM finance.seller_profiles p ORDER BY p.version DESC LIMIT 1
		  RETURNING id::text`, orderNo, number, seq, r.tag)
		if _, err := r.catalog.Exec(ctx, `INSERT INTO finance.invoice_copies (invoice_id, pdf) VALUES ($1::uuid, $2)`, id, pdf); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			for _, s := range []string{
				`DELETE FROM finance.invoice_copies WHERE invoice_id = $1::uuid`,
				`ALTER TABLE finance.invoices DISABLE TRIGGER invoices_guard`,
				`DELETE FROM finance.invoices WHERE id = $1::uuid`,
				`ALTER TABLE finance.invoices ENABLE TRIGGER invoices_guard`,
			} {
				var args []any
				if s[0] == 'D' {
					args = []any{id}
				}
				if _, err := r.catalog.Exec(context.Background(), s, args...); err != nil {
					t.Errorf("invoice cleanup: %v", err)
				}
			}
		})
		return number
	}
	number := issue(realNo)
	issue(testNo)
	store := PGStore{Pool: r.pool}

	got, err := store.Invoice(ctx, realNo, a)
	if err != nil || got.Number != number || string(got.PDF) != string(pdf) {
		t.Fatalf("owner: %q %v", got.Number, err)
	}
	if page, err := store.Order(ctx, realNo, a, ""); err != nil || page.Invoice != number {
		t.Fatalf("order page invoice %q %v", page.Invoice, err)
	}
	if _, err := store.Invoice(ctx, realNo, b); !errors.Is(err, ErrNoInvoice) {
		t.Fatalf("another shopper got the invoice: %v", err)
	}
	if _, err := store.Invoice(ctx, testNo, a); !errors.Is(err, ErrNoInvoice) {
		t.Fatalf("a test order gave an invoice: %v", err)
	}
	m := OrderMail{Store: store}
	if f := m.invoice(ctx, realID, realNo); f == nil || f.Number != number {
		t.Fatalf("On its way email invoice: %+v", f)
	}
	if f := m.invoice(ctx, testID, testNo); f != nil {
		t.Fatalf("a test order's email carries an invoice")
	}
}
