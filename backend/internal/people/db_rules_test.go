package people

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Database tests for the privacy and correctness rules around people (review fixes). Same rig as db_test.go.

func TestDBMixedCaseEmailIsTheSamePerson(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.customers (email, contact_ok) VALUES ('Test-Mixed@Example.invalid', true)`); err != nil {
		t.Fatal(err)
	}
	res, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "test-mixed@example.invalid"})
	if err != nil || !res.Joined {
		t.Fatalf("join with the lower case email = %+v, %v", res, err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customers WHERE email = 'test-mixed@example.invalid'`); n != 1 {
		t.Errorf("people with the email = %d, want 1", n)
	}
}

func TestDBTypedContactNeverTakesOverAnExistingPerson(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	const visitor = "test-e2e-visitor-0002-abcdef"
	t.Cleanup(func() {
		_, _ = r.pool.Exec(ctx, `DELETE FROM commerce.customer_visitors WHERE visitor_id LIKE 'test-e2e-visitor-%'`)
	})
	// A person who did not agree to be contacted (contact_ok false), already holding a device link.
	var id string
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.customers (phone, contact_ok) VALUES ('+919000000011', false) RETURNING id::text`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.customer_visitors (visitor_id, customer_id) VALUES ($1, $2)`, visitor, id); err != nil {
		t.Fatal(err)
	}
	// Someone else types that number from another browser, with Allow and their own visitor number.
	const other = "test-e2e-visitor-0003-abcdef"
	if _, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000011", Visitor: other, Consent: "all"}); err != nil {
		t.Fatal(err)
	}
	var ok bool
	if err := r.pool.QueryRow(ctx, `SELECT contact_ok FROM commerce.customers WHERE id = $1`, id).Scan(&ok); err != nil || ok {
		t.Errorf("contact_ok = %v, err %v: a typed join agreed to contact for an existing person", ok, err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_visitors WHERE visitor_id = $1`, other); n != 0 {
		t.Error("a typed join tied a visitor number to an existing person")
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_visitors WHERE visitor_id = $1 AND customer_id = $2`, visitor, id); n != 1 {
		t.Error("the existing device link was moved")
	}
	// A brand new person does get contact_ok.
	if _, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000012"}); err != nil {
		t.Fatal(err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customers WHERE phone = '+919000000012' AND contact_ok`); n != 1 {
		t.Error("a new person did not get contact_ok")
	}
}

func TestDBAnonymisedPeopleAreNotFound(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	first, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000013"})
	if err != nil {
		t.Fatal(err)
	}
	// Anonymising clears the contact (the table allows that only when anonymised_at is set) and keeps the token row.
	if _, err := r.pool.Exec(ctx, `UPDATE commerce.customers SET anonymised_at = now(), phone = NULL, email = NULL WHERE phone = '+919000000013'`); err != nil {
		t.Fatal(err)
	}
	if _, err := r.svc.Join(ctx, Request{List: product(r.b), Token: first.Token}); !errors.Is(err, ErrContactNeeded) {
		t.Errorf("a token of an anonymised person: err = %v, want ErrContactNeeded", err)
	}
	// Even a row that still holds a number or email is not found once it is anonymised.
	if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.customers (phone, email, anonymised_at) VALUES ('+919000000016', 'test-anon@example.invalid', now())`); err != nil {
		t.Fatal(err)
	}
	q := dbq.New(r.pool)
	if _, err := q.GetCustomerByPhone(ctx, "+919000000016"); err == nil {
		t.Error("an anonymised person was found by phone")
	}
	if _, err := q.GetCustomerByEmail(ctx, "TEST-anon@example.invalid"); err == nil {
		t.Error("an anonymised person was found by email")
	}
}

func TestDBOnlyTheNewestFiveTokensStay(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	made, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000014"})
	if err != nil || made.Token == "" {
		t.Fatalf("first join = %+v, %v", made, err)
	}
	// Typing the same number again earns no working token (only one that works for nobody, so the answer looks the
	// same), so a stranger cannot push the person's tokens out.
	for i := 0; i < 3; i++ {
		if res, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000014"}); err != nil || res.Token == "" {
			t.Fatalf("typed again = %+v, %v", res, err)
		}
	}
	var id string
	if err := r.pool.QueryRow(ctx, `SELECT id::text FROM commerce.customers WHERE phone = '+919000000014'`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_tokens WHERE customer_id = $1`, id); n != 1 {
		t.Fatalf("tokens after typing again = %d, want 1", n)
	}
	// The cap itself: a person's browsers (each made by its own new join) keep only the newest five tokens.
	tokens := []string{made.Token}
	for i := 0; i < 6; i++ {
		tok, err := newToken()
		if err != nil {
			t.Fatal(err)
		}
		if err := r.svc.Store.InTx(ctx, func(tx Tx) error { return tx.AddToken(ctx, id, HashToken(tok), time.Now().Add(time.Hour)) }); err != nil {
			t.Fatal(err)
		}
		tokens = append(tokens, tok)
		time.Sleep(5 * time.Millisecond)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_tokens WHERE customer_id = $1`, id); n != MaxTokensPerPerson {
		t.Errorf("tokens kept = %d, want %d", n, MaxTokensPerPerson)
	}
	for i, tok := range tokens {
		want := 0
		if i >= 2 {
			want = 1
		}
		if n := r.count(t, `SELECT count(*) FROM commerce.customer_tokens WHERE token_hash = $1`, HashToken(tok)); n != want {
			t.Errorf("token %d rows = %d, want %d", i, n, want)
		}
	}
}

func TestDBPruneExpiredTokens(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	res, err := r.svc.Join(ctx, Request{List: product(r.a), Contact: "9000000015", Consent: "all"})
	if err != nil {
		t.Fatal(err)
	}
	old, err := r.svc.Join(ctx, Request{List: product(r.b), Contact: "9000000015"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.pool.Exec(ctx, `UPDATE commerce.customer_tokens SET expires_at = now() - interval '1 hour' WHERE token_hash = $1`, HashToken(old.Token)); err != nil {
		t.Fatal(err)
	}
	if _, err := PruneTokens(ctx, dbq.New(r.pool)); err != nil {
		t.Fatal(err)
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_tokens WHERE token_hash = $1`, HashToken(old.Token)); n != 0 {
		t.Error("an expired token stayed")
	}
	if n := r.count(t, `SELECT count(*) FROM commerce.customer_tokens WHERE token_hash = $1`, HashToken(res.Token)); n != 1 {
		t.Error("a live token was removed")
	}
}
