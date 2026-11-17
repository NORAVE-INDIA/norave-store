package catalog

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Batch is a pre-order product's batch block (S8c): how many of its pieces are reserved, when reservations
// close and when it is dispatched by. Mission Control plans and opens batches; a piece is reserved when its
// payment is confirmed (S9a).
type Batch struct {
	Label    string `json:"label"`
	Pieces   int    `json:"pieces"`
	Reserved int    `json:"reserved"`
	GoAhead  int    `json:"go_ahead"`
	// ClosesOn is the last day of reservations and DispatchBy the day it is dispatched by, both YYYY-MM-DD.
	ClosesOn   string `json:"closes_on"`
	DispatchBy string `json:"dispatch_by"`
	// NewDate says the dispatch date was moved once, later.
	NewDate bool `json:"new_date"`
	// State is taking (reservations open), full (every piece reserved) or closed.
	State string `json:"state"`
}

// The batch states the store shows.
const (
	BatchTaking = "taking"
	BatchFull   = "full"
	BatchClosed = "closed"
)

// storeDay is the store's day: a closing day is a whole day in IST.
var storeDay = time.FixedZone("IST", 5*3600+30*60)

func n32(p *int32) int {
	if p == nil {
		return 0
	}
	return int(*p)
}

// batchOf turns the view's row into the block, or nil when the product has no batch.
func batchOf(r dbq.GetProductBatchRow) *Batch {
	if r.Number == nil {
		return nil
	}
	b := &Batch{
		Label: fmt.Sprintf("Batch %02d", *r.Number), Pieces: n32(r.Pieces), Reserved: n32(r.Held), GoAhead: n32(r.GoAhead),
		NewDate: r.Extended != nil && *r.Extended, State: BatchClosed,
	}
	if r.ClosesAt.Valid {
		// Reservations close at the start of the day after the closing day.
		b.ClosesOn = r.ClosesAt.Time.In(storeDay).Add(-time.Second).Format(time.DateOnly)
	}
	if r.DispatchBy.Valid {
		b.DispatchBy = r.DispatchBy.Time.Format(time.DateOnly)
	}
	switch {
	case r.Taking != nil && *r.Taking:
		b.State = BatchTaking
	case b.Reserved >= b.Pieces:
		b.State = BatchFull
	}
	return b
}

// batchFor reads a product's batch inside a product read.
func (s *Service) batchFor(ctx context.Context, id pgtype.UUID) (*Batch, error) {
	row, err := s.store.GetProductBatch(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read batch: %w", err)
	}
	return batchOf(row), nil
}

// Batch is the live batch of the product with this slug, never from the cache, or nil when it has none.
func (s *Service) Batch(ctx context.Context, slug string) (*Batch, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	row, err := s.store.GetProductBatchBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read batch: %w", err)
	}
	return batchOf(dbq.GetProductBatchRow(row)), nil
}
