package checkout

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Redeem codes in the store's database (Phase 7, step 7b1): the active code by its text, and its uses counted from
// orders under a lock on the code, at Pay and again when the payment arrives.

// FindCode is the active code with this text, with what it covers; false when there is none. A wrong code counts
// towards the shopper's network's day (codes.Lookup).
func (s PGStore) FindCode(ctx context.Context, text string) (codes.Code, bool, error) {
	return codes.Lookup(ctx, s.q(), text)
}

// checkCodeUses takes the code's lock and refuses a use over its limits, in the shopper's words. At Pay (paidOnly
// false) other shoppers' open checkouts count too, so a code is never handed out past its limit; when a payment
// arrives (paidOnly true, except the order being paid) only paid orders do. firstOnly checks the first order rule.
func checkCodeUses(ctx context.Context, q *dbq.Queries, c codes.Code, customerID, except pgtype.UUID, paidOnly, firstOnly bool) error {
	if err := q.LockCode(ctx, c.ID); err != nil {
		return fmt.Errorf("lock code: %w", err)
	}
	return codeUses(ctx, q, c, customerID, except, paidOnly, firstOnly)
}

// CodeAllowed reads, without a lock, whether this shopper may use the code now (the checkout page says so before
// Pay); Pay checks it again under the lock. A refusal is CodeRefused.
func (s PGStore) CodeAllowed(ctx context.Context, c codes.Code, customerID string) error {
	return codeUses(ctx, s.q(), c, nuid(customerID), pgtype.UUID{}, false, true)
}

func codeUses(ctx context.Context, q *dbq.Queries, c codes.Code, customerID, except pgtype.UUID, paidOnly, firstOnly bool) error {
	n, err := q.CodeUses(ctx, dbq.CodeUsesParams{CodeID: uid(c.ID), CustomerID: customerID, ExceptOrder: except, PaidOnly: paidOnly})
	if err != nil {
		return fmt.Errorf("count code uses: %w", err)
	}
	if c.MaxUses != nil && int(n.Total) >= *c.MaxUses {
		return CodeRefused{Words: codes.WordsUsedUp}
	}
	if c.ForCustomer != "" && c.ForCustomer != idOf(customerID) {
		return CodeRefused{Words: codes.WordsNotYours}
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
	c, on, err := codes.ByID(ctx, q, oc.CodeID)
	if err != nil || !on {
		return err
	}
	return checkCodeUses(ctx, q, c, oc.CustomerID, orderID, true, false)
}
