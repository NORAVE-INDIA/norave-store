package codes

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// Reading codes from Mission Control's views, for the bag and checkout alike.

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func codeOf(id string, text, kind, appliesTo *string, value *int32, minOrder *int64, maxUses, perPerson *int32,
	starts, ends pgtype.Timestamptz, firstOnly *bool, forCustomer pgtype.UUID) Code {
	c := Code{ID: id, Text: deref(text), Kind: deref(kind), AppliesTo: deref(appliesTo), Products: map[string]bool{}, Variants: map[string]bool{}}
	if value != nil {
		c.Value = int64(*value)
	}
	if minOrder != nil {
		c.MinOrderPaise = *minOrder
	}
	if maxUses != nil {
		n := int(*maxUses)
		c.MaxUses = &n
	}
	c.MaxPerPerson = 1
	if perPerson != nil {
		c.MaxPerPerson = int(*perPerson)
	}
	if starts.Valid {
		t := starts.Time
		c.StartsAt = &t
	}
	if ends.Valid {
		t := ends.Time
		c.EndsAt = &t
	}
	c.FirstOrderOnly = firstOnly != nil && *firstOnly
	if forCustomer.Valid {
		c.ForCustomer = visits.FormatUUID(forCustomer)
	}
	return c
}

// withTargets reads what the codes cover, in one read for all of them.
func withTargets(ctx context.Context, q *dbq.Queries, list []Code) error {
	at := map[string]*Code{}
	var ids []pgtype.UUID
	for i := range list {
		if list[i].AppliesTo == "chosen" || list[i].AppliesTo == "each" {
			at[list[i].ID] = &list[i]
			id, _ := visits.ParseUUID(list[i].ID) // read from the database a moment ago, so always well formed
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := q.CodeTargets(ctx, ids)
	if err != nil {
		return fmt.Errorf("read what the codes cover: %w", err)
	}
	for _, r := range rows {
		c := at[r.CodeID]
		switch {
		case c == nil:
		case c.AppliesTo == "each":
			if c.Own == nil {
				c.Own = map[string]Saving{}
			}
			key := r.ProductID
			if r.VariantID != "" {
				key = r.VariantID
			}
			c.Own[key] = Saving{Kind: r.Kind, Value: r.Value}
		case r.VariantID != "":
			c.Variants[r.VariantID] = true
		default:
			c.Products[r.ProductID] = true
		}
	}
	return nil
}

// Offered is the codes the bag shows this shopper by itself, each still theirs to use now; customer is not set for a
// guest.
func Offered(ctx context.Context, q *dbq.Queries, customer pgtype.UUID) ([]Code, error) {
	rows, err := q.CodesOffered(ctx, customer)
	if err != nil {
		return nil, fmt.Errorf("read the codes shown in the bag: %w", err)
	}
	list := make([]Code, 0, len(rows))
	for _, r := range rows {
		list = append(list, codeOf(r.ID, r.Code, r.Kind, r.AppliesTo, r.Value, r.MinOrderPaise, r.MaxUses, r.MaxPerPerson, r.StartsAt, r.EndsAt, r.FirstOrderOnly, r.ForCustomerID))
	}
	return list, withTargets(ctx, q, list)
}

// Use is whose use of a code is checked, and how. Except leaves one order out (the one being paid); PaidOnly counts
// paid orders alone, not other shoppers' open checkouts; FirstOrder checks the first order rule too.
type Use struct {
	Customer, Except     pgtype.UUID
	PaidOnly, FirstOrder bool
}

// UseRefused is why this shopper may not use the code, in their words, "" when they may: used up, kept for someone
// else, used already, or for a first order. One rule for the bag, checkout and the payment.
func UseRefused(ctx context.Context, q *dbq.Queries, c Code, u Use) (string, error) {
	id, _ := visits.ParseUUID(c.ID)
	n, err := q.CodeUses(ctx, dbq.CodeUsesParams{CodeID: id, CustomerID: u.Customer, ExceptOrder: u.Except, PaidOnly: u.PaidOnly})
	if err != nil {
		return "", fmt.Errorf("count code uses: %w", err)
	}
	switch {
	case c.MaxUses != nil && int(n.Total) >= *c.MaxUses:
		return WordsUsedUp, nil
	case c.ForCustomer != "" && c.ForCustomer != visits.FormatUUID(u.Customer):
		return WordsNotYours, nil
	case int(n.Mine) >= c.MaxPerPerson:
		return WordsYoursUsed, nil
	case u.FirstOrder && c.FirstOrderOnly:
		ordered, err := q.OrderedBefore(ctx, dbq.OrderedBeforeParams{CustomerID: u.Customer, ExceptOrder: u.Except})
		if err != nil {
			return "", fmt.Errorf("read earlier orders: %w", err)
		}
		if ordered {
			return WordsFirstOnly, nil
		}
	}
	return "", nil
}

// Find is the active code with this text, with what it covers; false when there is none.
func Find(ctx context.Context, q *dbq.Queries, text string) (Code, bool, error) {
	r, err := q.CodeByText(ctx, text)
	if errors.Is(err, pgx.ErrNoRows) {
		return Code{}, false, nil
	}
	if err != nil {
		return Code{}, false, fmt.Errorf("read code: %w", err)
	}
	list := []Code{codeOf(r.ID, r.Code, r.Kind, r.AppliesTo, r.Value, r.MinOrderPaise, r.MaxUses, r.MaxPerPerson, r.StartsAt, r.EndsAt, r.FirstOrderOnly, r.ForCustomerID)}
	if err := withTargets(ctx, q, list); err != nil {
		return Code{}, false, err
	}
	return list[0], true, nil
}

// ByID is the code with this id while it is on; false once it is switched off.
func ByID(ctx context.Context, q *dbq.Queries, id pgtype.UUID) (Code, bool, error) {
	r, err := q.CodeByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Code{}, false, nil
	}
	if err != nil {
		return Code{}, false, fmt.Errorf("read code: %w", err)
	}
	return codeOf(r.ID, r.Code, r.Kind, r.AppliesTo, r.Value, r.MinOrderPaise, r.MaxUses, r.MaxPerPerson, r.StartsAt, r.EndsAt, r.FirstOrderOnly, r.ForCustomerID), true, nil
}

// DailyTries is how many wrong codes a network may try in a day before it waits until tomorrow.
const DailyTries = 30

// ErrTooManyTries is a network that has used its wrong tries for today: no code is read for it until tomorrow.
var ErrTooManyTries = errors.New("too many wrong codes from this network today")

// WordsTooMany is ErrTooManyTries in the shopper's words.
const WordsTooMany = "Too many codes were tried from here today. Please try again tomorrow."

type networkKey struct{}

// WithNetwork marks a request's context with the shopper's network, so every code read for it counts wrong tries.
func WithNetwork(ctx context.Context, network string) context.Context {
	return context.WithValue(ctx, networkKey{}, network)
}

// Lookup is Find for a code a shopper's browser sent, typed or kept in its cookie (which the browser can set to
// anything). Every read takes one of the network's 30 tries for the day under a lock, so a burst at once cannot pass
// the cap; a code that exists gives its try back, so only wrong codes count. Once the day is used nothing is read, not
// even a real code (ErrTooManyTries), so the answer never tells a guesser which code exists. Text that cannot be a code
// reads nothing. Without a network in the context (jobs, tests) nothing is counted.
func Lookup(ctx context.Context, q *dbq.Queries, text string) (Code, bool, error) {
	if text == "" {
		return Code{}, false, nil
	}
	network, _ := ctx.Value(networkKey{}).(string)
	var try int64
	if network != "" {
		id, err := q.TakeCodeTry(ctx, dbq.TakeCodeTryParams{Network: network, Cap: DailyTries})
		if err != nil {
			return Code{}, false, fmt.Errorf("take a code try: %w", err)
		}
		if id == 0 {
			return Code{}, false, ErrTooManyTries
		}
		try = id
	}
	c, found, err := Find(ctx, q, text)
	if err != nil {
		return Code{}, false, err
	}
	if found && try != 0 {
		if err := q.GiveBackCodeTry(ctx, try); err != nil {
			return Code{}, false, fmt.Errorf("give back a code try: %w", err)
		}
	}
	return c, found, nil
}
