package checkout

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// The checkout steps on the shopper's visit (S9a-4c), for Mission Control's Funnel: checkout_open when checkout is
// read, pay_start when Pay makes an order (with its number, so the Funnel can tell which visits went on to pay, and
// the redeem code it was made with, so Live can say a code was used).
// Written by the server, never by the page.
const (
	StepCheckoutOpen = "checkout_open"
	StepPayStart     = "pay_start"
)

// step writes a checkout step on the visit. A missing or unknown visit writes nothing, and losing a step never fails
// the checkout.
func (s *Service) step(ctx context.Context, visit, name, order, code string) {
	if !uuidRe.MatchString(visit) {
		return
	}
	details := map[string]string{}
	if order != "" {
		details["order"] = order
	}
	if code != "" {
		details["code"] = code
	}
	if err := s.Store.AddEvent(ctx, visit, name, details, s.now()); err != nil {
		slog.WarnContext(ctx, "Checkout step not saved", "event", name, "order", order, "error", err)
	}
}

// AddEvent writes a checkout step on a visit the store counted, as the bag does; a visit it never counted is skipped.
func (s PGStore) AddEvent(ctx context.Context, visit, name string, details map[string]string, at time.Time) error {
	props, err := json.Marshal(details)
	if err != nil {
		return fmt.Errorf("step details: %w", err)
	}
	path := "/checkout"
	when := pgtype.Timestamptz{Time: at, Valid: true}
	return s.inTx(ctx, func(q *dbq.Queries) error {
		known, err := q.VisitKnown(ctx, uid(visit))
		if err != nil || !known {
			return err
		}
		if err := q.InsertVisitEvent(ctx, dbq.InsertVisitEventParams{VisitID: uid(visit), Name: name, Path: &path, Props: props, OccurredAt: when}); err != nil {
			return fmt.Errorf("save %s step: %w", name, err)
		}
		return q.TouchVisit(ctx, dbq.TouchVisitParams{ID: uid(visit), LastAt: when})
	})
}
