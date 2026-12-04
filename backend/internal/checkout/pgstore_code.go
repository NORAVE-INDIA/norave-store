package checkout

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Redeem codes in the store's database (Phase 7, step 7b1): the active code by its text, and its uses counted from
// orders under a lock on the code, at Pay and again when the payment arrives.

func codeOf(id string, text, kind, appliesTo *string, value *int32, minOrder *int64, maxUses, perPerson *int32,
	starts, ends pgtype.Timestamptz, firstOnly *bool) codes.Code {
	c := codes.Code{ID: id, Text: deref(text), Kind: deref(kind), AppliesTo: deref(appliesTo), Products: map[string]bool{}, Variants: map[string]bool{}}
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
	return c
}

func withTargets(ctx context.Context, q *dbq.Queries, c codes.Code) (codes.Code, error) {
	if c.AppliesTo != "chosen" {
		return c, nil
	}
	rows, err := q.CodeTargets(ctx, uid(c.ID))
	if err != nil {
		return codes.Code{}, fmt.Errorf("read what the code covers: %w", err)
	}
	for _, r := range rows {
		if r.VariantID != "" {
			c.Variants[r.VariantID] = true
		} else {
			c.Products[r.ProductID] = true
		}
	}
	return c, nil
}

// FindCode is the active code with this text, with what it covers; false when there is none.
func (s PGStore) FindCode(ctx context.Context, text string) (codes.Code, bool, error) {
	r, err := s.q().CodeByText(ctx, text)
	if errors.Is(err, pgx.ErrNoRows) {
		return codes.Code{}, false, nil
	}
	if err != nil {
		return codes.Code{}, false, fmt.Errorf("read code: %w", err)
	}
	c, err := withTargets(ctx, s.q(), codeOf(r.ID, r.Code, r.Kind, r.AppliesTo, r.Value, r.MinOrderPaise, r.MaxUses, r.MaxPerPerson, r.StartsAt, r.EndsAt, r.FirstOrderOnly))
	return c, err == nil, err
}

// PendingWithCode lists the shopper's own unpaid checkouts made with this code.
func (s PGStore) PendingWithCode(ctx context.Context, customerID, codeID string) ([]string, error) {
	rows, err := s.q().OwnPendingWithCode(ctx, dbq.OwnPendingWithCodeParams{CustomerID: uid(customerID), CodeID: uid(codeID)})
	if err != nil {
		return nil, fmt.Errorf("read checkouts with the code: %w", err)
	}
	out := make([]string, 0, len(rows))
	for _, id := range rows {
		out = append(out, idOf(id))
	}
	return out, nil
}

// checkCodeUses takes the code's lock and refuses a use over its limits, in the shopper's words. except leaves out the
// order being paid (the check when its payment arrives); firstOnly checks the first order rule too.
func checkCodeUses(ctx context.Context, q *dbq.Queries, c codes.Code, customerID, except pgtype.UUID, firstOnly bool) error {
	if err := q.LockCode(ctx, c.ID); err != nil {
		return fmt.Errorf("lock code: %w", err)
	}
	n, err := q.CodeUses(ctx, dbq.CodeUsesParams{CodeID: uid(c.ID), CustomerID: customerID, ExceptOrder: except})
	if err != nil {
		return fmt.Errorf("count code uses: %w", err)
	}
	if c.MaxUses != nil && int(n.Total) >= *c.MaxUses {
		return CodeRefused{Words: codes.WordsUsedUp}
	}
	if int(n.Mine) >= c.MaxPerPerson {
		return CodeRefused{Words: codes.WordsYoursUsed}
	}
	if firstOnly && c.FirstOrderOnly {
		ordered, err := q.OrderedBefore(ctx, dbq.OrderedBeforeParams{CustomerID: customerID, ExceptOrder: except})
		if err != nil {
			return fmt.Errorf("read earlier orders: %w", err)
		}
		if ordered {
			return CodeRefused{Words: codes.WordsFirstOnly}
		}
	}
	return nil
}

// recheckCode is the check when an order made with a code is paid: its other uses may have filled the code since
// Pay (a pre-order window can be paid after its hold ends). A code switched off since is kept: the shopper was given it.
func recheckCode(ctx context.Context, q *dbq.Queries, orderID pgtype.UUID) error {
	oc, err := q.OrderCode(ctx, orderID)
	if err != nil {
		return fmt.Errorf("read the order's code: %w", err)
	}
	if !oc.CodeID.Valid {
		return nil
	}
	r, err := q.CodeByID(ctx, oc.CodeID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read the order's code: %w", err)
	}
	c := codeOf(r.ID, r.Code, r.Kind, r.AppliesTo, r.Value, r.MinOrderPaise, r.MaxUses, r.MaxPerPerson, r.StartsAt, r.EndsAt, r.FirstOrderOnly)
	return checkCodeUses(ctx, q, c, oc.CustomerID, orderID, false)
}
