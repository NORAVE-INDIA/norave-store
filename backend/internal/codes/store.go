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

func withTargets(ctx context.Context, q *dbq.Queries, c Code) (Code, error) {
	if c.AppliesTo != "chosen" && c.AppliesTo != "each" {
		return c, nil
	}
	id, _ := visits.ParseUUID(c.ID) // read from the database a moment ago, so always well formed
	rows, err := q.CodeTargets(ctx, id)
	if err != nil {
		return Code{}, fmt.Errorf("read what the code covers: %w", err)
	}
	for _, r := range rows {
		if c.AppliesTo == "each" {
			if c.Own == nil {
				c.Own = map[string]Saving{}
			}
			key := r.ProductID
			if r.VariantID != "" {
				key = r.VariantID
			}
			c.Own[key] = Saving{Kind: r.Kind, Value: r.Value}
			continue
		}
		if r.VariantID != "" {
			c.Variants[r.VariantID] = true
		} else {
			c.Products[r.ProductID] = true
		}
	}
	return c, nil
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
	c, err := withTargets(ctx, q, codeOf(r.ID, r.Code, r.Kind, r.AppliesTo, r.Value, r.MinOrderPaise, r.MaxUses, r.MaxPerPerson, r.StartsAt, r.EndsAt, r.FirstOrderOnly, r.ForCustomerID))
	return c, err == nil, err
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
