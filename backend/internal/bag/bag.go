// Package bag is the shopper's bag. A guest's bag (S8a) is a browser's pieces, kept for 30 days against a random key
// the browser holds. A signed in shopper's bag belongs to the account (S8b-3): a guest bag on the device joins it on
// the next read. Every read is rechecked against today's prices, stock and selling state. A bag holds no stock
// (checkout does, S9a) and never a name, phone or email.
package bag

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
)

const (
	// MaxLines is the most different pieces a bag holds.
	MaxLines = 20
	// MaxQuantity is the most of one piece on a line.
	MaxQuantity = 10
	// KeepFor is how long a bag lasts after its last change.
	KeepFor = 30 * 24 * time.Hour
)

// The refusals a bag change can meet. The handler turns each into a plain answer for the shopper.
var (
	ErrBadRequest   = errors.New("bag: bad request")
	ErrNotAvailable = errors.New("bag: this piece cannot be added")
	ErrBatchFull    = errors.New("bag: every piece of the batch is reserved")
	ErrBatchClosed  = errors.New("bag: the batch is not taking reservations")
	ErrSoldOut      = errors.New("bag: none left")
	ErrFull         = errors.New("bag: full")
	ErrNoMore       = errors.New("bag: the line already holds all that is left")
	ErrNotFound     = errors.New("bag: not found")
)

var (
	keyRe  = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
	uuidRe = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

// Notes say what changed on a line since it was added. The store writes the words.
const (
	NotePriceChanged = "price_changed" // today's price differs from the price when it was added
	NoteLowered      = "lowered"       // fewer left than the line asks: shown at what is left
	NoteGone         = "gone"          // no longer on the store, back to Notify me, or none left
	NoteBatchFull    = "batch_full"    // a Pre-order piece whose batch has every piece reserved
	NoteBatchClosed  = "batch_closed"  // a Pre-order piece whose batch is not taking reservations
)

// The selling states a bag read can give besides notify, preorder, ready and gone (S8c): a Pre-order piece whose
// batch is not taking reservations cannot go in, or stay in, a bag.
const (
	stateBatchFull   = "batch_full"
	stateBatchClosed = "batch_closed"
)

// LineBatch is the batch a Pre-order line belongs to, as the bag says it.
type LineBatch struct {
	Label string `json:"label"`
	// DispatchBy is the day (YYYY-MM-DD) the batch is dispatched by, nil when not set yet.
	DispatchBy *string `json:"dispatch_by"`
}

// Line is one piece in the bag as the shopper sees it today.
type Line struct {
	ID        string `json:"id"`
	ProductID string `json:"-"`
	VariantID string `json:"-"`
	Slug      string `json:"slug"`
	Name      string `json:"name"`
	Size      string `json:"size"`
	// OtherSizes says the piece comes in another size too, so a size exchange means something (G4).
	OtherSizes      bool           `json:"other_sizes"`
	Colour          string         `json:"colour"`
	Quantity        int            `json:"quantity"`
	Max             int            `json:"max"`
	PricePaise      int64          `json:"price_paise"`
	MRPPaise        *int64         `json:"mrp_paise"`
	PriceAddedPaise int64          `json:"price_added_paise"`
	Image           *catalog.Image `json:"image"`
	Note            string         `json:"note"`
	// Batch is set on a Pre-order line: its batch and the day it is dispatched by.
	Batch *LineBatch `json:"batch"`
	// DiscountPaise is what the shopper's redeem code takes off this line, whole rupees (Phase 7).
	DiscountPaise int64 `json:"discount_paise"`
}

// Bag is the whole bag. Key is set only when this answer made a new guest bag, so the website can keep it. Account
// says the bag belongs to the signed in account, so the website drops any guest key it holds. MergeFull says a merge
// left pieces from the device out, because the bag already held MaxLines different pieces.
type Bag struct {
	Key           string `json:"key,omitempty"`
	Account       bool   `json:"account,omitempty"`
	MergeFull     bool   `json:"merge_full,omitempty"`
	Lines         []Line `json:"lines"`
	Count         int    `json:"count"`
	SubtotalPaise int64  `json:"subtotal_paise"`
	// The shopper's redeem code (Phase 7): its saving and the total after it, or why it gives nothing here. CodeKeep
	// says the code exists, so the website keeps it even when this bag does not reach it yet.
	DiscountPaise int64  `json:"discount_paise"`
	TotalPaise    int64  `json:"total_paise"`
	Code          string `json:"code,omitempty"`
	CodeTried     string `json:"code_tried,omitempty"`
	CodeProblem   string `json:"code_problem,omitempty"`
	CodeKeep      bool   `json:"code_keep,omitempty"`
	// Offers are the codes the bag shows by itself (G2), the one that saves the most first.
	Offers []Offer `json:"offers,omitempty"`
	// customer is the account the bag belongs to, "" for a guest: whose uses of a code count.
	customer string
}

// Row is a stored line joined with today's catalog. SellState is "gone" when the size or product is not on the store.
type Row struct {
	ID         string
	ProductID  string
	VariantID  string
	Quantity   int
	PriceAdded int64
	Slug       string
	Name       string
	SellState  string
	Size       string
	OtherSizes bool
	Colour     string
	Price      int64
	MRP        *int64
	Available  int
	Image      *catalog.Image
	Batch      *LineBatch
}

// Variant is a size that may be added, with what decides it.
type Variant struct {
	ID        string
	Slug      string
	Size      string
	Price     int64
	Available int
	SellState string
}

// LineRef is a stored line with what its events name. Before is what the line held ahead of an add; SellState
// ("gone" when the size left the store) and Available are today's, read with the line.
type LineRef struct {
	ID        string
	Quantity  int
	Before    int
	Slug      string
	Size      string
	SellState string
	Available int
}

// event is one bag event for the visit, written once the bag change itself is saved.
type event struct {
	visit, name, slug, size string
	quantity                int
	at                      time.Time
}

// Tx is what one change needs from the database, inside one transaction.
type Tx interface {
	// BagByKey finds a guest bag by its key and locks it for the change. An account's bag is never found by a key.
	BagByKey(ctx context.Context, hash []byte) (id string, ok bool, err error)
	NewBag(ctx context.Context, hash []byte, visit string, expires time.Time) (string, error)
	// LockAccount holds the account's bag for this transaction (two tabs at once make one bag).
	LockAccount(ctx context.Context, customer string) error
	// AccountBag finds the account's bag while it has not run out.
	AccountBag(ctx context.Context, customer string) (id string, ok bool, err error)
	// DropExpiredAccountBag lets go of an account's bag past its 30 days, before a new one is made.
	DropExpiredAccountBag(ctx context.Context, customer string) error
	NewAccountBag(ctx context.Context, customer, visit string, expires time.Time) (string, error)
	AdoptBag(ctx context.Context, bag, customer string) (bool, error)
	DeleteBag(ctx context.Context, bag string) error
	// PutLine sets a merged line to exactly quantity, keeping the price a line already there was added at.
	PutLine(ctx context.Context, bag, variant string, quantity int, price int64) error
	HasVariant(ctx context.Context, bag, variant string) (bool, error)
	TouchBag(ctx context.Context, id, visit string, expires time.Time) error
	Variant(ctx context.Context, id string) (Variant, bool, error)
	CountLines(ctx context.Context, bag string) (int, error)
	AddLine(ctx context.Context, bag, variant string, quantity int, price int64) (LineRef, error)
	Line(ctx context.Context, bag, line string) (LineRef, bool, error)
	SetQuantity(ctx context.Context, bag, line string, quantity int) (bool, error)
	RemoveLine(ctx context.Context, bag, line string) (bool, error)
	Lines(ctx context.Context, bag string) ([]Row, error)
	VisitKnown(ctx context.Context, visit string) (bool, error)
	AddEvent(ctx context.Context, visit, name, slug, size string, quantity int, at time.Time) error
}

// Store runs a change in one transaction.
type Store interface {
	InTx(ctx context.Context, fn func(Tx) error) error
}

// Service is the bag's rules. Who names the account a session token belongs to ("" when signed out or no token);
// without it every bag is a guest bag.
type Service struct {
	Store Store
	Now   func() time.Time
	Who   func(ctx context.Context, token string) (string, error)
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// HashKey is how a bag key is kept: its SHA-256.
func HashKey(key string) []byte {
	h := sha256.Sum256([]byte(key))
	return h[:]
}

func newKey() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("make bag key: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func canAdd(state string) bool { return state == "preorder" || state == "ready" }

// refusal is why a piece in this state cannot go in the bag.
func refusal(state string) error {
	switch state {
	case stateBatchFull:
		return ErrBatchFull
	case stateBatchClosed:
		return ErrBatchClosed
	}
	return ErrNotAvailable
}

// counted reports whether a line counts towards the bag's pieces and subtotal.
func (l Line) counted() bool {
	return l.Note != NoteGone && l.Note != NoteBatchFull && l.Note != NoteBatchClosed
}

// ShowLine turns a stored line into what the shopper sees today, and says what changed.
func ShowLine(r Row) Line {
	l := Line{
		ID: r.ID, ProductID: r.ProductID, VariantID: r.VariantID, Slug: r.Slug, Name: r.Name, Size: r.Size, OtherSizes: r.OtherSizes, Colour: r.Colour, Quantity: r.Quantity, Max: MaxQuantity,
		PricePaise: r.Price, MRPPaise: r.MRP, PriceAddedPaise: r.PriceAdded, Image: r.Image, Batch: r.Batch,
	}
	switch {
	case r.SellState == stateBatchFull:
		l.Note, l.Max = NoteBatchFull, 0
	case r.SellState == stateBatchClosed:
		l.Note, l.Max = NoteBatchClosed, 0
	case !canAdd(r.SellState), r.SellState == "ready" && r.Available <= 0:
		l.Note, l.Max = NoteGone, 0
	case r.SellState == "ready" && r.Quantity > r.Available:
		l.Note, l.Quantity, l.Max = NoteLowered, r.Available, min(MaxQuantity, r.Available)
	default:
		if r.SellState == "ready" {
			l.Max = min(MaxQuantity, r.Available)
		}
		if r.Price != r.PriceAdded {
			l.Note = NotePriceChanged
		}
	}
	return l
}

// Show is the whole bag from its stored lines: the count and subtotal leave out what is no longer available.
func Show(rows []Row) Bag {
	b := Bag{Lines: make([]Line, 0, len(rows))}
	for _, r := range rows {
		l := ShowLine(r)
		b.Lines = append(b.Lines, l)
		if l.counted() {
			b.Count += l.Quantity
			b.SubtotalPaise += int64(l.Quantity) * l.PricePaise
		}
	}
	b.TotalPaise = b.SubtotalPaise
	return b
}

// Change is who asks: the bag key the browser holds (may be empty), the visit it is on (may be empty) and the session
// token of a signed in shopper (may be empty).
type Change struct {
	Key     string
	Visit   string
	Session string
}

// account is the person a change's session belongs to, "" for a guest.
func (s *Service) account(ctx context.Context, c Change) (string, error) {
	if s.Who == nil || c.Session == "" {
		return "", nil
	}
	return s.Who(ctx, c.Session)
}

// Get reads a bag. A missing, broken or expired key is an empty bag, never an error. Signed in, it is the account's
// bag, and a guest bag still on the device joins it first.
func (s *Service) Get(ctx context.Context, c Change) (Bag, error) {
	customer, err := s.account(ctx, c)
	if err != nil {
		return Bag{}, err
	}
	if customer == "" && !keyRe.MatchString(c.Key) {
		return Show(nil), nil
	}
	full, err := s.settle(ctx, c.Key, customer)
	if err != nil {
		return Bag{}, err
	}
	var out Bag
	err = s.Store.InTx(ctx, func(tx Tx) error {
		f, err := s.find(ctx, tx, c.Key, customer, "", time.Time{}, false)
		f.mergeFull = full
		if err != nil || f.id == "" {
			out = f.wrap(Show(nil))
			return err
		}
		rows, err := tx.Lines(ctx, f.id)
		out = f.wrap(Show(rows))
		return err
	})
	return out, err
}

// Add puts a size in the bag, making the bag when there is none. A Ready to ship line never holds more than is left.
func (s *Service) Add(ctx context.Context, c Change, variantID string, quantity int) (Bag, error) {
	if !uuidRe.MatchString(variantID) || quantity < 1 || quantity > MaxQuantity {
		return Bag{}, ErrBadRequest
	}
	customer, err := s.account(ctx, c)
	if err != nil {
		return Bag{}, err
	}
	full, err := s.settle(ctx, c.Key, customer)
	if err != nil {
		return Bag{}, err
	}
	now := s.now()
	var (
		out   Bag
		ev    *event
		added int
	)
	err = s.Store.InTx(ctx, func(tx Tx) error {
		v, ok, err := tx.Variant(ctx, variantID)
		if err != nil {
			return err
		}
		if !ok {
			return ErrNotAvailable
		}
		if !canAdd(v.SellState) {
			return refusal(v.SellState)
		}
		if v.SellState == "ready" && v.Available <= 0 {
			return ErrSoldOut
		}
		visit, err := knownVisit(ctx, tx, c.Visit)
		if err != nil {
			return err
		}
		f, err := s.find(ctx, tx, c.Key, customer, visit, now, true)
		if err != nil {
			return err
		}
		f.mergeFull = full
		id := f.id
		if err := roomFor(ctx, tx, id, variantID); err != nil {
			return err
		}
		line, err := tx.AddLine(ctx, id, variantID, quantity, v.Price)
		if err != nil {
			return err
		}
		held := line.Quantity
		if v.SellState == "ready" && held > v.Available {
			// The line already holds all that is left: say so, and leave it as it was (the transaction is undone).
			if line.Before >= v.Available {
				return ErrNoMore
			}
			held = v.Available
			if _, err := tx.SetQuantity(ctx, id, line.ID, held); err != nil {
				return err
			}
		}
		if err := tx.TouchBag(ctx, id, visit, now.Add(KeepFor)); err != nil {
			return err
		}
		// The event counts what really went in: a line already at its limit adds nothing and says nothing.
		added = held - line.Before
		if visit != "" && added > 0 {
			ev = &event{visit: visit, name: "bag_add", slug: v.Slug, size: v.Size, quantity: added, at: now}
		}
		rows, err := tx.Lines(ctx, id)
		out = f.wrap(Show(rows))
		return err
	})
	if err != nil {
		return Bag{}, err
	}
	s.record(ctx, ev)
	slog.InfoContext(ctx, "Piece added to a bag", "quantity", max(added, 0), "pieces", out.Count, "account", customer != "")
	return out, nil
}

// roomFor refuses a new size once the bag holds MaxLines different pieces. More of a size already in it is fine. The
// bag is locked for the change (BagByKey, LockAccount), so two adds at once cannot both pass the limit.
func roomFor(ctx context.Context, tx Tx, bag, variantID string) error {
	n, err := tx.CountLines(ctx, bag)
	if err != nil || n < MaxLines {
		return err
	}
	has, err := tx.HasVariant(ctx, bag, variantID)
	if err != nil || has {
		return err
	}
	return ErrFull
}

// SetQuantity changes how many of one line. A Ready to ship line is kept within what is left, and a piece no
// longer on sale cannot be changed, only removed.
func (s *Service) SetQuantity(ctx context.Context, c Change, lineID string, quantity int) (Bag, error) {
	if !uuidRe.MatchString(lineID) || quantity < 1 || quantity > MaxQuantity {
		return Bag{}, ErrBadRequest
	}
	return s.change(ctx, c, lineID, func(tx Tx, bag string, line LineRef) (string, int, error) {
		if !canAdd(line.SellState) {
			return "", 0, refusal(line.SellState)
		}
		quantity := quantity
		if line.SellState == "ready" {
			if line.Available <= 0 {
				return "", 0, ErrSoldOut
			}
			quantity = min(quantity, line.Available)
		}
		ok, err := tx.SetQuantity(ctx, bag, lineID, quantity)
		if err != nil || !ok {
			return "", 0, notFoundOr(err)
		}
		return "bag_change", quantity, nil
	})
}

// Remove takes a line out of the bag.
func (s *Service) Remove(ctx context.Context, c Change, lineID string) (Bag, error) {
	if !uuidRe.MatchString(lineID) {
		return Bag{}, ErrBadRequest
	}
	return s.change(ctx, c, lineID, func(tx Tx, bag string, line LineRef) (string, int, error) {
		ok, err := tx.RemoveLine(ctx, bag, lineID)
		if err != nil || !ok {
			return "", 0, notFoundOr(err)
		}
		return "bag_remove", line.Quantity, nil
	})
}

func notFoundOr(err error) error {
	if err != nil {
		return err
	}
	return ErrNotFound
}

// change runs one edit of an existing line and writes its event.
func (s *Service) change(ctx context.Context, c Change, lineID string, edit func(tx Tx, bag string, line LineRef) (string, int, error)) (Bag, error) {
	customer, err := s.account(ctx, c)
	if err != nil {
		return Bag{}, err
	}
	if customer == "" && !keyRe.MatchString(c.Key) {
		return Bag{}, ErrNotFound
	}
	full, err := s.settle(ctx, c.Key, customer)
	if err != nil {
		return Bag{}, err
	}
	now := s.now()
	var (
		out Bag
		ev  *event
	)
	err = s.Store.InTx(ctx, func(tx Tx) error {
		f, err := s.find(ctx, tx, c.Key, customer, "", now, false)
		if err != nil {
			return err
		}
		f.mergeFull = full
		bag := f.id
		if bag == "" {
			return ErrNotFound
		}
		line, ok, err := tx.Line(ctx, bag, lineID)
		if err != nil {
			return err
		}
		if !ok {
			return ErrNotFound
		}
		name, quantity, err := edit(tx, bag, line)
		if err != nil {
			return err
		}
		visit, err := knownVisit(ctx, tx, c.Visit)
		if err != nil {
			return err
		}
		if err := tx.TouchBag(ctx, bag, visit, now.Add(KeepFor)); err != nil {
			return err
		}
		if visit != "" && line.Slug != "" {
			ev = &event{visit: visit, name: name, slug: line.Slug, size: line.Size, quantity: quantity, at: now}
		}
		rows, err := tx.Lines(ctx, bag)
		out = f.wrap(Show(rows))
		return err
	})
	if err != nil {
		return Bag{}, err
	}
	s.record(ctx, ev)
	return out, nil
}

// record writes a bag event after the change is saved, in its own transaction: an event that cannot be written is
// logged and dropped, and never undoes the shopper's change.
func (s *Service) record(ctx context.Context, ev *event) {
	if ev == nil {
		return
	}
	err := s.Store.InTx(ctx, func(tx Tx) error {
		return tx.AddEvent(ctx, ev.visit, ev.name, ev.slug, ev.size, ev.quantity, ev.at)
	})
	if err != nil {
		slog.WarnContext(ctx, "Bag event not saved", "event", ev.name, "error", err)
	}
}

// found is the bag a request works on: its id ("" when there is none yet and none was asked for), the new guest
// key when one was made, the account it belongs to ("" for a guest), and whether a merge left pieces out.
type found struct {
	id, made, customer string
	mergeFull          bool
}

// wrap puts what the website must know about the bag on its answer.
func (f found) wrap(b Bag) Bag {
	b.Key, b.Account, b.MergeFull = f.made, f.customer != "", f.mergeFull
	b.customer = f.customer
	return b
}

// settle joins a guest bag still on a signed in shopper's device to the account's bag, in its own transaction, so a
// change refused afterwards never undoes it. The guest bag becomes the account's when the account has none, or is
// merged into it. full says the merge left pieces out. Nothing to do for a guest or a device with no guest bag.
func (s *Service) settle(ctx context.Context, key, customer string) (full bool, err error) {
	if customer == "" || !keyRe.MatchString(key) {
		return false, nil
	}
	err = s.Store.InTx(ctx, func(tx Tx) error {
		guest, ok, err := tx.BagByKey(ctx, HashKey(key))
		if err != nil || !ok {
			return err
		}
		if err := tx.LockAccount(ctx, customer); err != nil {
			return err
		}
		own, ok, err := tx.AccountBag(ctx, customer)
		if err != nil {
			return err
		}
		if ok {
			full, err = merge(ctx, tx, guest, own)
			return err
		}
		if err := tx.DropExpiredAccountBag(ctx, customer); err != nil {
			return err
		}
		adopted, err := tx.AdoptBag(ctx, guest, customer)
		if err == nil && adopted {
			slog.InfoContext(ctx, "A bag joined an account")
		}
		return err
	})
	return full, err
}

// find gives the bag for a request. A guest's bag is found by its key, or made (with a new key) when create is set. A
// signed in shopper's bag is the account's (settle has already brought in any guest bag on the device); a change that
// may make it holds the account first, so two tabs at once end with one bag. A plain read takes no lock.
func (s *Service) find(ctx context.Context, tx Tx, key, customer, visit string, now time.Time, create bool) (found, error) {
	if customer == "" {
		var guest string
		if keyRe.MatchString(key) {
			id, ok, err := tx.BagByKey(ctx, HashKey(key))
			if err != nil {
				return found{}, err
			}
			if ok {
				guest = id
			}
		}
		if guest != "" || !create {
			return found{id: guest}, nil
		}
		made, err := newKey()
		if err != nil {
			return found{}, err
		}
		id, err := tx.NewBag(ctx, HashKey(made), visit, now.Add(KeepFor))
		return found{id: id, made: made}, err
	}
	if create {
		if err := tx.LockAccount(ctx, customer); err != nil {
			return found{}, err
		}
	}
	own, ok, err := tx.AccountBag(ctx, customer)
	if err != nil || ok || !create {
		return found{id: own, customer: customer}, err
	}
	if err := tx.DropExpiredAccountBag(ctx, customer); err != nil {
		return found{}, err
	}
	own, err = tx.NewAccountBag(ctx, customer, visit, now.Add(KeepFor))
	return found{id: own, customer: customer}, err
}

// merge moves a guest bag's pieces into the account's bag and removes the guest bag. The same piece in both keeps the
// larger quantity, never more than is left of a Ready to ship piece. The account's lines come first: past MaxLines
// different pieces, the rest are left out and full is true. A merge writes no bag events, so signing in never counts
// as adding to a bag.
func merge(ctx context.Context, tx Tx, from, into string) (full bool, err error) {
	have, err := tx.Lines(ctx, into)
	if err != nil {
		return false, err
	}
	incoming, err := tx.Lines(ctx, from)
	if err != nil {
		return false, err
	}
	held := make(map[string]int, len(have))
	for _, r := range have {
		held[r.VariantID] = r.Quantity
	}
	lines, moved := len(have), 0
	for _, r := range incoming {
		q, already := held[r.VariantID]
		if !already && lines >= MaxLines {
			full = true
			continue
		}
		target := max(q, r.Quantity)
		if r.SellState == "ready" && r.Available > 0 {
			target = min(target, r.Available)
		}
		target = min(max(target, 1), MaxQuantity)
		if !already {
			lines++
		} else if target == q {
			continue
		}
		if err := tx.PutLine(ctx, into, r.VariantID, target, r.PriceAdded); err != nil {
			return false, err
		}
		held[r.VariantID] = target
		moved++
	}
	if err := tx.DeleteBag(ctx, from); err != nil {
		return false, err
	}
	slog.InfoContext(ctx, "A device's bag joined an account's bag", "lines_moved", moved, "left_out", full)
	return full, nil
}

// knownVisit keeps a visit only when the store counted it, so a made up number never lands in the events.
func knownVisit(ctx context.Context, tx Tx, visit string) (string, error) {
	if !uuidRe.MatchString(visit) {
		return "", nil
	}
	ok, err := tx.VisitKnown(ctx, visit)
	if err != nil || !ok {
		return "", err
	}
	return visit, nil
}
