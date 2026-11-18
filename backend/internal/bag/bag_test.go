package bag

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
)

// fake keeps bags in memory, behaving like the queries in db/queries/bag.sql.
type fake struct {
	bags     map[string]string // key hash -> bag id
	owner    map[string]string // bag id -> account, for an account's bag
	lines    map[string][]*fline
	variants map[string]Variant
	visits   map[string]bool
	events   []string
	n        int
	// failEvents makes every event write fail, as a database hiccup would.
	failEvents bool
}

type fline struct {
	id, variant string
	quantity    int
	price       int64
}

func newFake() *fake {
	return &fake{bags: map[string]string{}, owner: map[string]string{}, lines: map[string][]*fline{}, variants: map[string]Variant{}, visits: map[string]bool{}}
}

func (f *fake) InTx(_ context.Context, fn func(Tx) error) error { return fn(f) }

func (f *fake) next(p string) string {
	f.n++
	return fmt.Sprintf("%s0000000-0000-4000-8000-%012d", p, f.n)
}

func (f *fake) BagByKey(_ context.Context, h []byte) (string, bool, error) {
	id, ok := f.bags[string(h)]
	if !ok || f.owner[id] != "" {
		return "", false, nil // a key never opens an account's bag
	}
	return id, true, nil
}
func (f *fake) LockAccount(context.Context, string) error           { return nil }
func (f *fake) DropExpiredAccountBag(context.Context, string) error { return nil }
func (f *fake) AccountBag(_ context.Context, customer string) (string, bool, error) {
	for id, c := range f.owner {
		if c == customer {
			return id, true, nil
		}
	}
	return "", false, nil
}
func (f *fake) NewAccountBag(_ context.Context, customer, _ string, _ time.Time) (string, error) {
	id := f.next("b")
	f.bags["account "+id] = id
	f.owner[id] = customer
	return id, nil
}
func (f *fake) AdoptBag(_ context.Context, bag, customer string) (bool, error) {
	if f.owner[bag] != "" {
		return false, nil
	}
	f.owner[bag] = customer
	return true, nil
}
func (f *fake) DeleteBag(_ context.Context, bag string) error {
	for h, id := range f.bags {
		if id == bag {
			delete(f.bags, h)
		}
	}
	delete(f.owner, bag)
	delete(f.lines, bag)
	return nil
}
func (f *fake) PutLine(_ context.Context, bag, variant string, q int, price int64) error {
	for _, l := range f.lines[bag] {
		if l.variant == variant {
			l.quantity = q
			return nil
		}
	}
	f.lines[bag] = append(f.lines[bag], &fline{id: f.next("1"), variant: variant, quantity: q, price: price})
	return nil
}
func (f *fake) HasVariant(_ context.Context, bag, variant string) (bool, error) {
	for _, l := range f.lines[bag] {
		if l.variant == variant {
			return true, nil
		}
	}
	return false, nil
}
func (f *fake) NewBag(_ context.Context, h []byte, _ string, _ time.Time) (string, error) {
	id := f.next("b")
	f.bags[string(h)] = id
	return id, nil
}
func (f *fake) TouchBag(context.Context, string, string, time.Time) error { return nil }
func (f *fake) Variant(_ context.Context, id string) (Variant, bool, error) {
	v, ok := f.variants[id]
	return v, ok, nil
}
func (f *fake) CountLines(_ context.Context, bag string) (int, error) { return len(f.lines[bag]), nil }
func (f *fake) AddLine(_ context.Context, bag, variant string, q int, price int64) (LineRef, error) {
	for _, l := range f.lines[bag] {
		if l.variant == variant {
			before := l.quantity
			l.quantity, l.price = min(10, l.quantity+q), price
			return LineRef{ID: l.id, Quantity: l.quantity, Before: before}, nil
		}
	}
	l := &fline{id: f.next("1"), variant: variant, quantity: q, price: price}
	f.lines[bag] = append(f.lines[bag], l)
	return LineRef{ID: l.id, Quantity: q}, nil
}
func (f *fake) find(bag, line string) *fline {
	for _, l := range f.lines[bag] {
		if l.id == line {
			return l
		}
	}
	return nil
}
func (f *fake) Line(_ context.Context, bag, line string) (LineRef, bool, error) {
	l := f.find(bag, line)
	if l == nil {
		return LineRef{}, false, nil
	}
	v, ok := f.variants[l.variant]
	state := v.SellState
	if !ok {
		state = "gone"
	}
	return LineRef{ID: l.id, Quantity: l.quantity, Slug: v.Slug, Size: v.Size, SellState: state, Available: v.Available}, true, nil
}
func (f *fake) SetQuantity(_ context.Context, bag, line string, q int) (bool, error) {
	l := f.find(bag, line)
	if l == nil {
		return false, nil
	}
	l.quantity = q
	return true, nil
}
func (f *fake) RemoveLine(_ context.Context, bag, line string) (bool, error) {
	for i, l := range f.lines[bag] {
		if l.id == line {
			f.lines[bag] = append(f.lines[bag][:i], f.lines[bag][i+1:]...)
			return true, nil
		}
	}
	return false, nil
}
func (f *fake) Lines(_ context.Context, bag string) ([]Row, error) {
	var out []Row
	for _, l := range f.lines[bag] {
		v, ok := f.variants[l.variant]
		state := v.SellState
		if !ok {
			state = "gone"
		}
		out = append(out, Row{ID: l.id, VariantID: l.variant, Quantity: l.quantity, PriceAdded: l.price, Slug: v.Slug, Name: "Hat", SellState: state, Size: v.Size, Price: v.Price, Available: v.Available})
	}
	return out, nil
}
func (f *fake) VisitKnown(_ context.Context, v string) (bool, error) { return f.visits[v], nil }
func (f *fake) AddEvent(_ context.Context, _ string, name, slug, size string, q int, _ time.Time) error {
	if f.failEvents {
		return errors.New("events table unavailable")
	}
	f.events = append(f.events, fmt.Sprintf("%s %s %s %d", name, slug, size, q))
	return nil
}

const (
	pre   = "aaaaaaaa-0000-4000-8000-000000000001"
	ready = "aaaaaaaa-0000-4000-8000-000000000002"
	notif = "aaaaaaaa-0000-4000-8000-000000000003"
	visit = "cccccccc-0000-4000-8000-000000000001"
)

func setup() (*fake, *Service) {
	f := newFake()
	f.variants[pre] = Variant{ID: pre, Slug: "ranch-hat", Size: "M", Price: 349900, Available: 0, SellState: "preorder"}
	f.variants[ready] = Variant{ID: ready, Slug: "cognac-boot", Size: "UK 8", Price: 899900, Available: 2, SellState: "ready"}
	f.variants[notif] = Variant{ID: notif, Slug: "belt", Size: "32", Price: 149900, Available: 5, SellState: "notify"}
	f.visits[visit] = true
	return f, &Service{Store: f, Now: func() time.Time { return time.Date(2026, 11, 16, 10, 0, 0, 0, time.UTC) }}
}

func TestAddMakesABagAndKeepsAddingToIt(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	b, err := s.Add(ctx, Change{Visit: visit}, pre, 1)
	if err != nil || b.Key == "" || b.Count != 1 || b.SubtotalPaise != 349900 {
		t.Fatalf("first add = %+v, %v", b, err)
	}
	again, err := s.Add(ctx, Change{Key: b.Key, Visit: visit}, pre, 2)
	if err != nil || again.Key != "" || len(again.Lines) != 1 || again.Count != 3 {
		t.Fatalf("second add = %+v, %v", again, err)
	}
	if len(f.events) != 2 || f.events[0] != "bag_add ranch-hat M 1" {
		t.Errorf("events %v", f.events)
	}
	// A made up visit number never lands in the events.
	if _, err := s.Add(ctx, Change{Key: b.Key, Visit: "dddddddd-0000-4000-8000-000000000009"}, pre, 1); err != nil || len(f.events) != 2 {
		t.Errorf("unknown visit: events %v, err %v", f.events, err)
	}
}

func TestAddRefusals(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	for name, c := range map[string]struct {
		variant string
		q       int
		want    error
	}{
		"notify me product": {notif, 1, ErrNotAvailable},
		"unknown size":      {"aaaaaaaa-0000-4000-8000-000000000099", 1, ErrNotAvailable},
		"not a size":        {"x", 1, ErrBadRequest},
		"zero":              {pre, 0, ErrBadRequest},
		"too many":          {pre, 11, ErrBadRequest},
	} {
		if _, err := s.Add(ctx, Change{}, c.variant, c.q); !errors.Is(err, c.want) {
			t.Errorf("%s: err %v, want %v", name, err, c.want)
		}
	}
	f.variants[ready] = Variant{ID: ready, Slug: "cognac-boot", Size: "UK 8", Price: 899900, Available: 0, SellState: "ready"}
	if _, err := s.Add(ctx, Change{}, ready, 1); !errors.Is(err, ErrSoldOut) {
		t.Errorf("sold out: %v", err)
	}
}

func TestReadyToShipNeverHoldsMoreThanIsLeft(t *testing.T) {
	_, s := setup()
	b, err := s.Add(context.Background(), Change{}, ready, 5)
	if err != nil || b.Lines[0].Quantity != 2 || b.Lines[0].Max != 2 || b.Lines[0].Note != "" {
		t.Fatalf("capped add = %+v, %v", b.Lines, err)
	}
}

func TestAddEventCountsWhatReallyWentIn(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	b, _ := s.Add(ctx, Change{Visit: visit}, ready, 1)
	// Two are left: asking for five more adds one, and asking again adds none and says so.
	if _, err := s.Add(ctx, Change{Key: b.Key, Visit: visit}, ready, 5); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Add(ctx, Change{Key: b.Key, Visit: visit}, ready, 1); !errors.Is(err, ErrNoMore) {
		t.Fatalf("add at the limit = %v", err)
	}
	if fmt.Sprint(f.events) != "[bag_add cognac-boot UK 8 1 bag_add cognac-boot UK 8 1]" {
		t.Errorf("events %v", f.events)
	}
}

func TestAddAgainKeepsTodaysPrice(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	b, _ := s.Add(ctx, Change{}, pre, 1)
	v := f.variants[pre]
	v.Price = 399900
	f.variants[pre] = v
	if l := mustGet(t, s, b.Key).Lines[0]; l.Note != NotePriceChanged {
		t.Fatalf("before adding again: note %q", l.Note)
	}
	got, err := s.Add(ctx, Change{Key: b.Key}, pre, 1)
	if err != nil || got.Lines[0].Note != "" || got.Lines[0].PriceAddedPaise != 399900 || got.SubtotalPaise != 2*399900 {
		t.Fatalf("after adding again = %+v, %v", got, err)
	}
}

func TestChangeKeepsReadyToShipWithinWhatIsLeft(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	b, _ := s.Add(ctx, Change{Visit: visit}, ready, 1)
	line := b.Lines[0].ID
	got, err := s.SetQuantity(ctx, Change{Key: b.Key, Visit: visit}, line, 5)
	if err != nil || got.Lines[0].Quantity != 2 || f.lines[f.bags[string(HashKey(b.Key))]][0].quantity != 2 {
		t.Fatalf("set past stock = %+v, %v", got.Lines, err)
	}
	if f.events[len(f.events)-1] != "bag_change cognac-boot UK 8 2" {
		t.Errorf("events %v", f.events)
	}
	v := f.variants[ready]
	v.Available = 0
	f.variants[ready] = v
	if _, err := s.SetQuantity(ctx, Change{Key: b.Key}, line, 1); !errors.Is(err, ErrSoldOut) {
		t.Errorf("sold out since: %v", err)
	}
	v.SellState = "notify"
	f.variants[ready] = v
	if _, err := s.SetQuantity(ctx, Change{Key: b.Key}, line, 1); !errors.Is(err, ErrNotAvailable) {
		t.Errorf("back to notify me: %v", err)
	}
	if _, err := s.Remove(ctx, Change{Key: b.Key}, line); err != nil {
		t.Errorf("a piece off sale can still be removed: %v", err)
	}
}

func TestAnEventThatFailsNeverUndoesTheChange(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	f.failEvents = true
	b, err := s.Add(ctx, Change{Visit: visit}, pre, 1)
	if err != nil || b.Count != 1 {
		t.Fatalf("add = %+v, %v", b, err)
	}
	if got, err := s.SetQuantity(ctx, Change{Key: b.Key, Visit: visit}, b.Lines[0].ID, 3); err != nil || got.Count != 3 {
		t.Fatalf("set = %+v, %v", got, err)
	}
	if got := mustGet(t, s, b.Key); got.Count != 3 {
		t.Errorf("kept bag = %+v", got)
	}
}

func mustGet(t *testing.T, s *Service, key string) Bag {
	t.Helper()
	b, err := s.Get(context.Background(), Change{Key: key})
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestAFullBagTakesMoreOfASizeItHolds(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	b, _ := s.Add(ctx, Change{}, pre, 1)
	bagID := f.bags[string(HashKey(b.Key))]
	for i := 1; i < MaxLines; i++ {
		f.lines[bagID] = append(f.lines[bagID], &fline{id: f.next("1"), variant: fmt.Sprintf("eeeeeeee-0000-4000-8000-%012d", i), quantity: 1})
	}
	if _, err := s.Add(ctx, Change{Key: b.Key}, ready, 1); !errors.Is(err, ErrFull) {
		t.Errorf("new size in a full bag: %v", err)
	}
	if _, err := s.Add(ctx, Change{Key: b.Key}, pre, 1); err != nil {
		t.Errorf("more of a size already in a full bag: %v", err)
	}
}

func TestChangeAndRemove(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	b, _ := s.Add(ctx, Change{Visit: visit}, pre, 1)
	line := b.Lines[0].ID
	got, err := s.SetQuantity(ctx, Change{Key: b.Key, Visit: visit}, line, 4)
	if err != nil || got.Count != 4 {
		t.Fatalf("set = %+v, %v", got, err)
	}
	got, err = s.Remove(ctx, Change{Key: b.Key, Visit: visit}, line)
	if err != nil || len(got.Lines) != 0 || got.Count != 0 {
		t.Fatalf("remove = %+v, %v", got, err)
	}
	if fmt.Sprint(f.events) != "[bag_add ranch-hat M 1 bag_change ranch-hat M 4 bag_remove ranch-hat M 4]" {
		t.Errorf("events %v", f.events)
	}
	// Another browser's key, no key, or a line that is gone: not found, nothing changes.
	other, _ := s.Add(ctx, Change{}, pre, 1)
	if _, err := s.Remove(ctx, Change{Key: other.Key}, line); !errors.Is(err, ErrNotFound) {
		t.Errorf("someone else's line: %v", err)
	}
	if _, err := s.SetQuantity(ctx, Change{}, other.Lines[0].ID, 2); !errors.Is(err, ErrNotFound) {
		t.Errorf("no key: %v", err)
	}
}

func TestGetWithNoBagIsEmpty(t *testing.T) {
	_, s := setup()
	for _, key := range []string{"", "short", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"} {
		b, err := s.Get(context.Background(), Change{Key: key})
		if err != nil || len(b.Lines) != 0 || b.Lines == nil {
			t.Errorf("key %q: %+v, %v", key, b, err)
		}
	}
}

func TestShowLineSaysWhatChanged(t *testing.T) {
	base := Row{ID: "l", Quantity: 2, PriceAdded: 100, Price: 100, SellState: "preorder", Available: 0}
	cases := []struct {
		name     string
		edit     func(r *Row)
		note     string
		quantity int
		max      int
	}{
		{"pre-order, unchanged", func(*Row) {}, "", 2, 10},
		{"price changed", func(r *Row) { r.Price = 120 }, NotePriceChanged, 2, 10},
		{"back to notify me", func(r *Row) { r.SellState = "notify" }, NoteGone, 2, 0},
		{"gone from the store", func(r *Row) { r.SellState = "gone" }, NoteGone, 2, 0},
		{"ready, enough left", func(r *Row) { r.SellState, r.Available = "ready", 5 }, "", 2, 5},
		{"ready, fewer left", func(r *Row) { r.SellState, r.Available = "ready", 1 }, NoteLowered, 1, 1},
		{"ready, none left", func(r *Row) { r.SellState, r.Available = "ready", 0 }, NoteGone, 2, 0},
	}
	for _, c := range cases {
		r := base
		c.edit(&r)
		l := ShowLine(r)
		if l.Note != c.note || l.Quantity != c.quantity || l.Max != c.max {
			t.Errorf("%s: note %q quantity %d max %d", c.name, l.Note, l.Quantity, l.Max)
		}
	}
	// Lines no longer available stay in the list but out of the count and the subtotal.
	b := Show([]Row{base, {ID: "g", Quantity: 3, Price: 500, SellState: "gone"}})
	if len(b.Lines) != 2 || b.Count != 2 || b.SubtotalPaise != 200 {
		t.Errorf("show = %+v", b)
	}
}

// A Pre-order piece goes in, and changes, only while its batch takes reservations (S8c).
func TestPreOrderNeedsABatchTakingReservations(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	b, err := s.Add(ctx, Change{}, pre, 1)
	if err != nil {
		t.Fatal(err)
	}
	for state, want := range map[string]error{stateBatchFull: ErrBatchFull, stateBatchClosed: ErrBatchClosed} {
		v := f.variants[pre]
		v.SellState = state
		f.variants[pre] = v
		if _, err := s.Add(ctx, Change{Key: b.Key}, pre, 1); !errors.Is(err, want) {
			t.Errorf("add when %s: %v, want %v", state, err, want)
		}
		if _, err := s.SetQuantity(ctx, Change{Key: b.Key}, b.Lines[0].ID, 2); !errors.Is(err, want) {
			t.Errorf("change when %s: %v, want %v", state, err, want)
		}
		got, err := s.Get(ctx, Change{Key: b.Key})
		if err != nil || len(got.Lines) != 1 || got.Lines[0].Note != state || got.Lines[0].Max != 0 || got.Count != 0 || got.SubtotalPaise != 0 {
			t.Errorf("bag when %s: %+v %v", state, got, err)
		}
	}
}

func TestShowLineKeepsTheBatch(t *testing.T) {
	r := Row{ID: "l", Quantity: 1, PriceAdded: 100, Price: 100, SellState: "preorder", Batch: &LineBatch{Label: "Batch 01", DispatchBy: new("2027-01-15")}}
	if l := ShowLine(r); l.Batch == nil || l.Batch.Label != "Batch 01" || l.Note != "" || l.Max != MaxQuantity {
		t.Errorf("line %+v", l)
	}
}

func TestAddMoreThanIsLeftOfALineThatHasItAllIsRefused(t *testing.T) {
	f, s := setup()
	ctx := context.Background()
	b, _ := s.Add(ctx, Change{}, ready, 2)
	v := f.variants[ready]
	v.Available = 1
	f.variants[ready] = v
	if _, err := s.Add(ctx, Change{Key: b.Key}, ready, 1); !errors.Is(err, ErrNoMore) {
		t.Fatalf("add past what is left = %v", err)
	}
}

const (
	shopper = "eeeeeeee-0000-4000-8000-000000000001"
	other   = "eeeeeeee-0000-4000-8000-000000000002"
	belt    = "aaaaaaaa-0000-4000-8000-000000000004"
)

// signedIn is a Service whose sessions "s-<account>" belong to that account.
func signedIn() (*fake, *Service) {
	f, s := setup()
	f.variants[belt] = Variant{ID: belt, Slug: "belt", Size: "34", Price: 249900, Available: 9, SellState: "ready"}
	s.Who = func(_ context.Context, token string) (string, error) {
		switch token {
		case "s-" + shopper:
			return shopper, nil
		case "s-" + other:
			return other, nil
		}
		return "", nil
	}
	return f, s
}

func TestSignedInAddsGoToTheAccountsBagWithNoKey(t *testing.T) {
	f, s := signedIn()
	ctx := context.Background()
	b, err := s.Add(ctx, Change{Session: "s-" + shopper, Visit: visit}, pre, 1)
	if err != nil || b.Key != "" || !b.Account || b.Count != 1 {
		t.Fatalf("add = %+v, %v", b, err)
	}
	// Another device signed in to the same account sees the same bag.
	got, err := s.Get(ctx, Change{Session: "s-" + shopper})
	if err != nil || got.Count != 1 || !got.Account {
		t.Fatalf("other device = %+v, %v", got, err)
	}
	// Another account sees its own empty bag.
	if got, _ := s.Get(ctx, Change{Session: "s-" + other}); got.Count != 0 {
		t.Fatalf("someone else's bag = %+v", got)
	}
	if len(f.events) != 1 {
		t.Errorf("events %v", f.events)
	}
}

func TestSigningInMergesTheDevicesBag(t *testing.T) {
	f, s := signedIn()
	ctx := context.Background()
	// The phone, signed in: 1 hat. The computer, as a guest: 2 hats and 1 belt.
	if _, err := s.Add(ctx, Change{Session: "s-" + shopper}, pre, 1); err != nil {
		t.Fatal(err)
	}
	guest, _ := s.Add(ctx, Change{}, pre, 2)
	if _, err := s.Add(ctx, Change{Key: guest.Key}, belt, 1); err != nil {
		t.Fatal(err)
	}
	events := len(f.events)
	got, err := s.Get(ctx, Change{Key: guest.Key, Session: "s-" + shopper})
	if err != nil || !got.Account || got.MergeFull || len(got.Lines) != 2 || got.Count != 3 {
		t.Fatalf("merged = %+v, %v", got, err)
	}
	// The same piece keeps the larger quantity.
	for _, l := range got.Lines {
		if l.Slug == "ranch-hat" && l.Quantity != 2 {
			t.Errorf("hat quantity %d, want 2", l.Quantity)
		}
	}
	// The guest bag is gone, so its key now finds nothing, and the merge wrote no events.
	if b, _ := s.Get(ctx, Change{Key: guest.Key}); b.Count != 0 {
		t.Errorf("guest key after the merge = %+v", b)
	}
	if len(f.events) != events {
		t.Errorf("a merge wrote events: %v", f.events[events:])
	}
}

func TestAGuestBagBecomesTheAccountsWhenItHasNone(t *testing.T) {
	f, s := signedIn()
	ctx := context.Background()
	guest, _ := s.Add(ctx, Change{}, belt, 2)
	got, err := s.Get(ctx, Change{Key: guest.Key, Session: "s-" + shopper})
	if err != nil || got.Count != 2 || !got.Account {
		t.Fatalf("adopted = %+v, %v", got, err)
	}
	// Signed out, the same key no longer opens it: the device starts a new bag.
	if b, _ := s.Get(ctx, Change{Key: guest.Key}); b.Count != 0 || b.Account {
		t.Errorf("old key after sign out = %+v", b)
	}
	if b, _ := s.Add(ctx, Change{Key: guest.Key}, pre, 1); b.Key == "" || b.Count != 1 {
		t.Errorf("guest add after sign out = %+v", b)
	}
	if len(f.owner) != 1 {
		t.Errorf("account bags %v", f.owner)
	}
}

func TestAMergeNeverPassesWhatIsLeftOrTwentyPieces(t *testing.T) {
	f, s := signedIn()
	ctx := context.Background()
	// The account holds 19 different pieces; the device holds 2 boots (1 left now) and 2 new pieces.
	for i := range 19 {
		id := fmt.Sprintf("ffffffff-0000-4000-8000-%012d", i)
		f.variants[id] = Variant{ID: id, Slug: fmt.Sprintf("p%d", i), Size: "M", Price: 1000, Available: 0, SellState: "preorder"}
		if _, err := s.Add(ctx, Change{Session: "s-" + shopper}, id, 1); err != nil {
			t.Fatal(err)
		}
	}
	guest, _ := s.Add(ctx, Change{}, ready, 2)
	_, _ = s.Add(ctx, Change{Key: guest.Key}, pre, 1)
	_, _ = s.Add(ctx, Change{Key: guest.Key}, belt, 1)
	v := f.variants[ready]
	v.Available = 1
	f.variants[ready] = v
	got, err := s.Get(ctx, Change{Key: guest.Key, Session: "s-" + shopper})
	if err != nil || len(got.Lines) != MaxLines || !got.MergeFull {
		t.Fatalf("merged = %d lines, full %v, %v", len(got.Lines), got.MergeFull, err)
	}
	for _, l := range got.Lines {
		if l.Slug == "cognac-boot" && l.Quantity != 1 {
			t.Errorf("boots %d, want what is left (1)", l.Quantity)
		}
	}
}

func TestSignedInChangesWorkOnTheAccountsBagOnly(t *testing.T) {
	_, s := signedIn()
	ctx := context.Background()
	mine, _ := s.Add(ctx, Change{Session: "s-" + shopper}, belt, 1)
	line := mine.Lines[0].ID
	if _, err := s.SetQuantity(ctx, Change{Session: "s-" + other}, line, 3); !errors.Is(err, ErrNotFound) {
		t.Errorf("another account changed my line: %v", err)
	}
	if _, err := s.Remove(ctx, Change{}, line); !errors.Is(err, ErrNotFound) {
		t.Errorf("a guest removed my line: %v", err)
	}
	got, err := s.SetQuantity(ctx, Change{Session: "s-" + shopper}, line, 3)
	if err != nil || got.Count != 3 {
		t.Fatalf("set = %+v, %v", got, err)
	}
}

func TestASessionLookupThatFailsIsAnError(t *testing.T) {
	_, s := setup()
	s.Who = func(context.Context, string) (string, error) { return "", errors.New("database down") }
	if _, err := s.Get(context.Background(), Change{Session: "x"}); err == nil {
		t.Fatal("a failed session lookup read a bag")
	}
}
