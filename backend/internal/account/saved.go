package account

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Saved pieces (Phase 4, step 4c; account plan item 6): a signed in shopper saves a piece with the heart and finds it
// again on the account page. Only a live piece can be saved; one that stops being live (unpublished, archived or in
// the trash, which can be restored) is hidden from the list and kept.

// MaxSaved is the most pieces one person keeps.
const MaxSaved = 200

var (
	// ErrTooManySaved is a save past MaxSaved.
	ErrTooManySaved = errors.New("too many saved pieces")
	// ErrNoSuchPiece is a save of a piece that is not on the store.
	ErrNoSuchPiece = errors.New("no live piece at that address")
)

// SavedPiece is one saved piece as the account page shows it.
type SavedPiece struct {
	catalog.Card
	SavedAt time.Time `json:"saved_at"`
}

// Saved answers the signed in shopper's saved pieces that are live, newest first.
func (s *Service) Saved(ctx context.Context, token string) ([]SavedPiece, error) {
	ses, err := s.session(ctx, token)
	if err != nil {
		return nil, err
	}
	rows, err := s.Store.SavedPieces(ctx, ses.CustomerID)
	if err != nil {
		return nil, err
	}
	ids := make([]pgtype.UUID, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ProductID)
	}
	cards, err := s.Cards(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make([]SavedPiece, 0, len(rows))
	for _, r := range rows {
		if c, ok := cards[r.ProductID]; ok {
			out = append(out, SavedPiece{Card: c, SavedAt: r.SavedAt.Time})
		}
	}
	return out, nil
}

// Save keeps a live piece (on true) or lets it go (on false). Saving twice is one; letting go of one not saved is fine.
func (s *Service) Save(ctx context.Context, token, slug string, on bool) error {
	if slug == "" || len(slug) > 200 {
		return ErrBadRequest
	}
	ses, err := s.session(ctx, token)
	if err != nil {
		return err
	}
	id, err := s.Store.LiveProductID(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		if !on {
			return nil // a piece gone from the store can no longer be found by its address; nothing to let go
		}
		return ErrNoSuchPiece
	}
	if err != nil {
		return err
	}
	if !on {
		return s.Store.Unsave(ctx, ses.CustomerID, id)
	}
	// shortcut: the count and the insert are two steps, so two saves at the same moment may pass 200 by one; fine for
	// a list kept by one person.
	n, err := s.Store.CountSaved(ctx, ses.CustomerID)
	if err != nil {
		return err
	}
	if n >= MaxSaved {
		return ErrTooManySaved
	}
	return s.Store.SaveProduct(ctx, ses.CustomerID, id)
}

// SavedPieces reads the person's saved piece ids, newest first.
func (s PGStore) SavedPieces(ctx context.Context, customerID string) ([]dbq.SavedPieceIDsRow, error) {
	rows, err := s.q().SavedPieceIDs(ctx, uid(customerID))
	if err != nil {
		return nil, fmt.Errorf("read saved pieces: %w", err)
	}
	return rows, nil
}

// CountSaved counts the person's saved pieces.
func (s PGStore) CountSaved(ctx context.Context, customerID string) (int, error) {
	n, err := s.q().CountSavedPieces(ctx, uid(customerID))
	if err != nil {
		return 0, fmt.Errorf("count saved pieces: %w", err)
	}
	return int(n), nil
}

// SaveProduct keeps one piece; saving twice is one row.
func (s PGStore) SaveProduct(ctx context.Context, customerID string, productID pgtype.UUID) error {
	if err := s.q().SavePiece(ctx, dbq.SavePieceParams{CustomerID: uid(customerID), ProductID: productID}); err != nil {
		return fmt.Errorf("save piece: %w", err)
	}
	return nil
}

// Unsave lets one piece go.
func (s PGStore) Unsave(ctx context.Context, customerID string, productID pgtype.UUID) error {
	if err := s.q().UnsavePiece(ctx, dbq.UnsavePieceParams{CustomerID: uid(customerID), ProductID: productID}); err != nil {
		return fmt.Errorf("unsave piece: %w", err)
	}
	return nil
}

// LiveProductID finds a live product by its web address; pgx.ErrNoRows when there is none.
func (s PGStore) LiveProductID(ctx context.Context, slug string) (pgtype.UUID, error) {
	return s.q().LiveProductIDBySlug(ctx, &slug)
}
