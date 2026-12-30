package visits

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// PGStore keeps visits and events in the analytics schema.
type PGStore struct{ Pool *pgxpool.Pool }

// InTx runs fn in one transaction.
func (s PGStore) InTx(ctx context.Context, fn func(Tx) error) error {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(pgTx{q: dbq.New(tx)}); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

type pgTx struct{ q *dbq.Queries }

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func (t pgTx) FindVisit(ctx context.Context, id string) (ExistingVisit, bool, error) {
	u, _ := ParseUUID(id)
	row, err := t.q.GetVisitForJoin(ctx, u)
	if errors.Is(err, pgx.ErrNoRows) {
		return ExistingVisit{}, false, nil
	}
	if err != nil {
		return ExistingVisit{}, false, fmt.Errorf("read visit: %w", err)
	}
	return ExistingVisit{DayID: row.DayID, LastAt: row.LastAt.Time}, true, nil
}

func (t pgTx) HasEarlierVisit(ctx context.Context, visitorID string) (bool, error) {
	ok, err := t.q.HasEarlierVisit(ctx, &visitorID)
	if err != nil {
		return false, fmt.Errorf("look for earlier visit: %w", err)
	}
	return ok, nil
}

func (t pgTx) InsertVisit(ctx context.Context, v NewVisit) (string, error) {
	id, err := t.q.InsertVisit(ctx, dbq.InsertVisitParams{
		VisitorID: optional(v.VisitorID), DayID: v.DayID, StartedAt: ts(v.StartedAt), LandingPath: v.LandingPath,
		Source: v.Origin.Source, Medium: optional(v.Origin.Medium), Campaign: optional(v.Origin.Campaign),
		Content: optional(v.Origin.Content), Term: optional(v.Origin.Term), ReferrerHost: optional(v.Origin.ReferrerHost),
		Device: v.Device, City: optional(v.City), Region: optional(v.Region),
		ReturningVisitor: v.ReturningVisitor, Consent: v.Consent,
	})
	if err != nil {
		return "", fmt.Errorf("save visit: %w", err)
	}
	return FormatUUID(id), nil
}

func (t pgTx) InsertEvent(ctx context.Context, visitID string, e Event) error {
	u, _ := ParseUUID(visitID)
	path := e.Path
	if err := t.q.InsertVisitEvent(ctx, dbq.InsertVisitEventParams{
		VisitID: u, Name: e.Name, Path: &path, Props: e.Props, OccurredAt: ts(e.At),
	}); err != nil {
		return fmt.Errorf("save event: %w", err)
	}
	return nil
}

func (t pgTx) TouchVisit(ctx context.Context, visitID string, tc Touch) error {
	u, _ := ParseUUID(visitID)
	if err := t.q.TouchVisit(ctx, dbq.TouchVisitParams{
		ID: u, LastAt: ts(tc.LastAt), LastPath: optional(tc.LastPath), Pages: int32(tc.Pages), Side: optional(tc.Side), //nolint:gosec // at most 50
	}); err != nil {
		return fmt.Errorf("update visit: %w", err)
	}
	return nil
}
