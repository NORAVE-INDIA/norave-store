package account

import (
	"context"
	"crypto/rand"
	"fmt"
	"math/big"
	"strings"
	"testing"
)

// TestDBMergePeople runs Mission Control's merge (Phase 6b) as Mission Control: a guest who left a number and joined
// two lists, one of them also joined by the account, is merged into the account. Refusals first, then the merge.
func TestDBMergePeople(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	acct, _ := r.signIn(t, "m", r.email("m"))
	n, _ := rand.Int(rand.Reader, big.NewInt(1_000_000_000))
	phone := fmt.Sprintf("+919%09d", n.Int64())
	var guest string
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.customers (email, phone, contact_ok, signup_page, signup_at, created_at)
	  VALUES ($1, $2, true, 'home', now() - interval '2 days', now() - interval '3 days') RETURNING id::text`, r.email("g"), phone).Scan(&guest); err != nil {
		t.Fatal(err)
	}
	var l1, l2 string
	if err := r.pool.QueryRow(ctx, `SELECT uuidv7()::text, uuidv7()::text`).Scan(&l1, &l2); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{
		`INSERT INTO commerce.list_joins (customer_id, list_kind, list_id, joined_at) VALUES ('` + guest + `', 'product', '` + l1 + `', now() - interval '3 days')`,
		`INSERT INTO commerce.list_joins (customer_id, list_kind, list_id) VALUES ('` + guest + `', 'product', '` + l2 + `')`,
		`INSERT INTO commerce.list_joins (customer_id, list_kind, list_id) VALUES ('` + acct.CustomerID + `', 'product', '` + l1 + `')`,
		`INSERT INTO commerce.consents (customer_id, channel, yes, place, words) VALUES ('` + guest + `', 'new_batches', true, 'signup', 'Every new batch')`,
		`INSERT INTO commerce.customer_visitors (visitor_id, customer_id) VALUES ('test` + r.tag[len(r.tag)-8:] + `merge0000', '` + guest + `')`,
	} {
		if _, err := r.pool.Exec(ctx, q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	merge := func(from, into string) string {
		t.Helper()
		var out string
		if err := r.peer.QueryRow(ctx, `SELECT row_to_json(commerce.mc_merge_people($1::uuid, $2::uuid))::text`, from, into).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	for _, c := range []struct{ from, into, want string }{
		{guest, guest, `"result":"same"`},
		{acct.CustomerID, guest, `"result":"into_no_account"`},
	} {
		if got := merge(c.from, c.into); !strings.Contains(got, c.want) {
			t.Errorf("merge(%s, %s) = %s, want %s", c.from, c.into, got, c.want)
		}
	}
	// A record with an account, a forgotten one, and one whose email placed an order are never merged away.
	other, _ := r.signIn(t, "o", r.email("o"))
	var forgotten string
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.customers (email, anonymised_at) VALUES ($1, now()) RETURNING id::text`, r.email("f")).Scan(&forgotten); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ from, want string }{
		{other.CustomerID, `"result":"from_has_account"`},
		{forgotten, `"result":"forgotten"`},
	} {
		if got := merge(c.from, acct.CustomerID); !strings.Contains(got, c.want) {
			t.Errorf("merge(%s) = %s, want %s", c.from, got, c.want)
		}
	}
	// An order placed without a person, by email only (orders are never made here: an existing one is borrowed).
	var orderEmail string
	if err := r.peer.QueryRow(ctx, `SELECT o.email::text FROM commerce.orders o WHERE o.customer_id IS NULL
	  AND NOT EXISTS (SELECT 1 FROM commerce.customers c WHERE c.email = o.email) LIMIT 1`).Scan(&orderEmail); err == nil {
		var buyer string
		if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.customers (email, contact_ok) VALUES ($1, true) RETURNING id::text`, orderEmail).Scan(&buyer); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			_, _ = r.pool.Exec(context.Background(), `DELETE FROM commerce.customers WHERE id = $1::uuid`, buyer)
		})
		if got := merge(buyer, acct.CustomerID); !strings.Contains(got, `"result":"from_has_orders"`) {
			t.Errorf("a record whose email placed an order = %s", got)
		}
	} else {
		t.Log("no order without a person on this database: the email rule was not exercised")
	}

	want := `{"result":"merged","lists_moved":1,"lists_joined":1,"visitors":1,"choices":1,"phone_moved":true}`
	if got := merge(guest, acct.CustomerID); got != want {
		t.Fatalf("merge = %s, want %s", got, want)
	}
	var left int
	var gotPhone, page string
	var batches bool
	if err := r.peer.QueryRow(ctx, `SELECT (SELECT count(*) FROM commerce.customers WHERE id = $1::uuid)::int,
	  coalesce(c.phone, ''), coalesce(c.signup_page, ''),
	  (c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL)))
	  FROM commerce.customers c WHERE c.id = $2::uuid`, guest, acct.CustomerID).Scan(&left, &gotPhone, &page, &batches); err != nil {
		t.Fatal(err)
	}
	if left != 0 || gotPhone != phone || page != "home" || !batches {
		t.Errorf("after merge: guest rows %d, phone %q, signup %q, every batch %v", left, gotPhone, page, batches)
	}
	// Both lists on the account, each with the guest's list yes; the shared one keeps the earlier join.
	var lists, yes int
	var earlier bool
	if err := r.peer.QueryRow(ctx, `SELECT count(*)::int, count(*) FILTER (WHERE told_ok)::int,
	  bool_or(list_id = $2::uuid AND joined_at < now() - interval '2 days')
	  FROM commerce.list_joins WHERE customer_id = $1::uuid`, acct.CustomerID, l1).Scan(&lists, &yes, &earlier); err != nil {
		t.Fatal(err)
	}
	if lists != 2 || yes != 2 || !earlier {
		t.Errorf("account lists %d, with a yes %d, earlier join kept %v", lists, yes, earlier)
	}
	if got := merge(guest, acct.CustomerID); !strings.Contains(got, `"result":"not_found"`) {
		t.Errorf("merging a merged record again = %s", got)
	}
}
