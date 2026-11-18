package account

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"testing"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/bag"
)

// Database tests for the bag with an account (S8b-3), on the shared Neon dev branch, off unless NORAVE_DB_TESTS=1.
// The bags are made with made up sizes (a bag line has no foreign key to the catalog), so every line reads as no
// longer on the store; the merge and the guest key rules are what is tested. The people are removed afterwards and
// their bags go with them; the guest bags are removed by key.

func bagKey(t *testing.T) string {
	t.Helper()
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

// guestBag makes a guest bag with the given sizes and quantities and returns its key.
func (r *dbRig) guestBag(t *testing.T, lines map[string]int) string {
	t.Helper()
	ctx := context.Background()
	key := bagKey(t)
	var id string
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.bags (key_hash, expires_at) VALUES ($1, now() + interval '1 day') RETURNING id::text`,
		bag.HashKey(key)).Scan(&id); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = r.pool.Exec(context.Background(), `DELETE FROM commerce.bags WHERE key_hash = $1`, bag.HashKey(key))
	})
	r.addLines(t, id, lines)
	return key
}

func (r *dbRig) addLines(t *testing.T, bagID string, lines map[string]int) {
	t.Helper()
	for variant, q := range lines {
		if _, err := r.pool.Exec(context.Background(), `INSERT INTO commerce.bag_lines (bag_id, variant_id, quantity, price_paise_added)
			VALUES ($1::uuid, $2::uuid, $3, 100000)`, bagID, variant, q); err != nil {
			t.Fatal(err)
		}
	}
}

func TestDBSigningInMergesTheDeviceBagIntoTheAccountsBag(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	who, _ := r.signIn(t, "bag", r.email("bag"))
	svc := &bag.Service{Store: bag.PGStore{Pool: r.pool}, Now: time.Now,
		Who: func(context.Context, string) (string, error) { return who.CustomerID, nil }}
	const hat, belt = "dddddddd-0000-4000-8000-000000000001", "dddddddd-0000-4000-8000-000000000002"

	// The account already holds 1 hat (from another phone).
	var own string
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.bags (key_hash, customer_id, expires_at)
		VALUES ($1, $2::uuid, now() + interval '1 day') RETURNING id::text`, bag.HashKey(bagKey(t)), who.CustomerID).Scan(&own); err != nil {
		t.Fatal(err)
	}
	r.addLines(t, own, map[string]int{hat: 1})
	// This device holds 2 hats and 1 belt as a guest.
	key := r.guestBag(t, map[string]int{hat: 2, belt: 1})

	got, err := svc.Get(ctx, bag.Change{Key: key, Session: "signed-in"})
	if err != nil || !got.Account || len(got.Lines) != 2 {
		t.Fatalf("merged = %+v, %v", got, err)
	}
	var hats int
	if err := r.pool.QueryRow(ctx, `SELECT quantity FROM commerce.bag_lines WHERE bag_id = $1::uuid AND variant_id = $2::uuid`, own, hat).Scan(&hats); err != nil || hats != 2 {
		t.Fatalf("hats in the account bag = %d, %v (want the larger, 2)", hats, err)
	}
	// The guest bag is gone, and its key now opens nothing.
	var left int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM commerce.bags WHERE key_hash = $1`, bag.HashKey(key)).Scan(&left); err != nil || left != 0 {
		t.Fatalf("guest bags left = %d, %v", left, err)
	}
	guest := &bag.Service{Store: bag.PGStore{Pool: r.pool}}
	if b, err := guest.Get(ctx, bag.Change{Key: key}); err != nil || len(b.Lines) != 0 {
		t.Fatalf("old key = %+v, %v", b, err)
	}
	// Reading again changes nothing.
	if again, err := svc.Get(ctx, bag.Change{Key: key, Session: "signed-in"}); err != nil || len(again.Lines) != 2 {
		t.Fatalf("read again = %+v, %v", again, err)
	}
}

func TestDBAGuestBagBecomesTheAccountsAndItsKeyStopsOpeningIt(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	who, _ := r.signIn(t, "adopt", r.email("adopt"))
	svc := &bag.Service{Store: bag.PGStore{Pool: r.pool}, Now: time.Now,
		Who: func(context.Context, string) (string, error) { return who.CustomerID, nil }}
	key := r.guestBag(t, map[string]int{"dddddddd-0000-4000-8000-000000000003": 1})

	got, err := svc.Get(ctx, bag.Change{Key: key, Session: "signed-in"})
	if err != nil || !got.Account || len(got.Lines) != 1 {
		t.Fatalf("adopted = %+v, %v", got, err)
	}
	var owner string
	if err := r.pool.QueryRow(ctx, `SELECT coalesce(customer_id::text, '') FROM commerce.bags WHERE key_hash = $1`, bag.HashKey(key)).Scan(&owner); err != nil || owner != who.CustomerID {
		t.Fatalf("bag owner = %q, %v", owner, err)
	}
	// Signed out on this device (the key kept by mistake): the key never opens the account's bag.
	guest := &bag.Service{Store: bag.PGStore{Pool: r.pool}}
	if b, err := guest.Get(ctx, bag.Change{Key: key}); err != nil || len(b.Lines) != 0 {
		t.Fatalf("the old key opened the account's bag: %+v, %v", b, err)
	}
	// Two signed in reads at once, each from a device with its own guest bag, end with one bag for the account.
	keys := []string{r.guestBag(t, map[string]int{"dddddddd-0000-4000-8000-000000000004": 1}), r.guestBag(t, map[string]int{"dddddddd-0000-4000-8000-000000000005": 1})}
	errs := make(chan error, len(keys))
	for _, k := range keys {
		go func() {
			_, err := svc.Get(ctx, bag.Change{Key: k, Session: "signed-in"})
			errs <- err
		}()
	}
	for range keys {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}
	var bags, lines int
	if err := r.pool.QueryRow(ctx, `SELECT count(DISTINCT b.id), count(l.id) FROM commerce.bags b LEFT JOIN commerce.bag_lines l ON l.bag_id = b.id
		WHERE b.customer_id = $1::uuid`, who.CustomerID).Scan(&bags, &lines); err != nil || bags != 1 || lines != 3 {
		t.Fatalf("account bags = %d with %d lines, %v (want 1 with 3)", bags, lines, err)
	}
}

func TestDBARefusedChangeKeepsTheMergeThatCameFirst(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	who, _ := r.signIn(t, "keep", r.email("keep"))
	svc := &bag.Service{Store: bag.PGStore{Pool: r.pool}, Now: time.Now,
		Who: func(context.Context, string) (string, error) { return who.CustomerID, nil }}
	key := r.guestBag(t, map[string]int{"dddddddd-0000-4000-8000-000000000006": 2})
	// The first call after signing in is a change the store refuses (a line that is not there).
	if _, err := svc.Remove(ctx, bag.Change{Key: key, Session: "signed-in"}, "dddddddd-0000-4000-8000-0000000000ff"); !errors.Is(err, bag.ErrNotFound) {
		t.Fatalf("remove = %v", err)
	}
	// The guest bag still joined the account.
	var lines int
	if err := r.pool.QueryRow(ctx, `SELECT count(l.id) FROM commerce.bags b JOIN commerce.bag_lines l ON l.bag_id = b.id
		WHERE b.customer_id = $1::uuid`, who.CustomerID).Scan(&lines); err != nil || lines != 1 {
		t.Fatalf("account lines = %d, %v (want 1)", lines, err)
	}
}
