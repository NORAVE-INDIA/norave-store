package checkout

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Reviews from anyone signed in (owner, 11 Dec 2026; migration 00053): a shopper reviews a piece from its page without
// an order. It shows their name but never "Verified buyer", and waits for the team like every review. Someone who kept
// the piece is sent to their order instead, where the review shows as a verified buyer's; reviewing it there later
// takes the earlier review's place (AdoptOpenReview in WriteReview), so an earlier review never turns verified by itself.

// ErrReviewAsBuyer means the shopper kept this piece, so they review it from that order as a verified buyer.
var ErrReviewAsBuyer = errors.New("checkout: review this piece from the order it came in")

// OpenReviewPage is what a piece's page shows the signed in shopper about their own review of it: the review written
// without an order, if any, and the order in which they kept the piece, if any (the page then links to it).
type OpenReviewPage struct {
	Review    *LineReview `json:"review"`
	KeptOrder string      `json:"kept_order"`
}

// OpenReview is the shopper's own review of the piece with this slug and where they kept it.
func (b *Book) OpenReview(ctx context.Context, token, slug string) (OpenReviewPage, error) {
	sh, _, err := b.shopper(ctx, token)
	if err != nil {
		return OpenReviewPage{}, err
	}
	return b.Records.OpenReview(ctx, sh.CustomerID, slug)
}

// WriteOpenReview writes or changes the shopper's review of a piece from its page and answers the page as it is now.
func (b *Book) WriteOpenReview(ctx context.Context, token, slug string, w ReviewWrite) (OpenReviewPage, error) {
	stars, body, photos, err := checkReview(w)
	if err != nil {
		return OpenReviewPage{}, err
	}
	if w.Fit != "" { // only a buyer says how it fitted
		return OpenReviewPage{}, ErrFitNotAsked
	}
	sh, _, err := b.shopper(ctx, token)
	if err != nil {
		return OpenReviewPage{}, err
	}
	if !account.NameOK(sh.Name) {
		return OpenReviewPage{}, ErrNameNeeded
	}
	if err := b.Records.WriteOpenReview(ctx, sh.CustomerID, slug, stars, body, photos, w.KeepPhotos); err != nil {
		return OpenReviewPage{}, err
	}
	slog.InfoContext(ctx, "A shopper reviewed a piece from its page", "piece", slug, "stars", stars, "photos", len(photos))
	return b.Records.OpenReview(ctx, sh.CustomerID, slug)
}

// RemoveOpenReview removes the shopper's review of a piece written from its page: it leaves the store at once.
func (b *Book) RemoveOpenReview(ctx context.Context, token, slug string) (OpenReviewPage, error) {
	sh, _, err := b.shopper(ctx, token)
	if err != nil {
		return OpenReviewPage{}, err
	}
	if err := b.Records.RemoveOpenReview(ctx, sh.CustomerID, slug); err != nil {
		return OpenReviewPage{}, err
	}
	slog.InfoContext(ctx, "A shopper removed their review of a piece", "piece", slug)
	return b.Records.OpenReview(ctx, sh.CustomerID, slug)
}

// liveProduct is the id of the piece on sale with this slug, or ErrNotFound.
func liveProduct(ctx context.Context, q *dbq.Queries, slug string) (pgtype.UUID, error) {
	p, err := q.GetCatalogProductBySlug(ctx, &slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return pgtype.UUID{}, ErrNotFound
	}
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("read piece: %w", err)
	}
	return p.ID, nil
}

// keptOrder is the number of the newest order in which the person kept the piece, "" when none.
func keptOrder(ctx context.Context, q *dbq.Queries, customerID string, product pgtype.UUID) (string, error) {
	n, err := q.KeptOrderOfProduct(ctx, dbq.KeptOrderOfProductParams{CustomerID: uid(customerID), ProductID: product})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read kept order: %w", err)
	}
	return n, nil
}

// OpenReview implements Records.
func (s PGStore) OpenReview(ctx context.Context, customerID, slug string) (OpenReviewPage, error) {
	q := s.q()
	pid, err := liveProduct(ctx, q, slug)
	if err != nil {
		return OpenReviewPage{}, err
	}
	var page OpenReviewPage
	if page.KeptOrder, err = keptOrder(ctx, q, customerID, pid); err != nil {
		return OpenReviewPage{}, err
	}
	r, err := q.OpenReview(ctx, dbq.OpenReviewParams{CustomerID: uid(customerID), ProductID: pid})
	if errors.Is(err, pgx.ErrNoRows) {
		return page, nil
	}
	if err != nil {
		return OpenReviewPage{}, fmt.Errorf("read own review: %w", err)
	}
	state, reason := reviewState(r.State, r.HideReason, false)
	page.Review = &LineReview{Stars: int(r.Stars), Body: r.Body, State: state, Reason: reason, Photos: int(r.Photos),
		PhotosShown: r.PhotosShown, WrittenAt: r.WrittenAt.Time}
	if state == "shown" {
		page.Review.Reply = r.Reply
	}
	return page, nil
}

// WriteOpenReview implements Records: the hour's limit, a piece on sale the person has not kept, then the review and
// its photos in one transaction.
func (s PGStore) WriteOpenReview(ctx context.Context, customerID, slug string, stars int16, body string, photos [][]byte, keepPhotos bool) error {
	return s.inTx(ctx, func(q *dbq.Queries) error {
		if err := underReviewLimit(ctx, q, customerID); err != nil {
			return err
		}
		pid, err := liveProduct(ctx, q, slug)
		if err != nil {
			return err
		}
		kept, err := keptOrder(ctx, q, customerID, pid)
		if err != nil {
			return err
		}
		if kept != "" {
			return ErrReviewAsBuyer
		}
		id, err := q.WriteOpenReview(ctx, dbq.WriteOpenReviewParams{CustomerID: uid(customerID), ProductID: pid, Stars: stars, Body: body})
		if err != nil {
			return fmt.Errorf("write review: %w", err)
		}
		if err := q.NoteReviewWrite(ctx, uid(customerID)); err != nil {
			return fmt.Errorf("note review write: %w", err)
		}
		return savePhotos(ctx, q, id, photos, keepPhotos)
	})
}

// RemoveOpenReview implements Records; a piece without the person's review answers not found.
func (s PGStore) RemoveOpenReview(ctx context.Context, customerID, slug string) error {
	q := s.q()
	pid, err := liveProduct(ctx, q, slug)
	if err != nil {
		return err
	}
	n, err := q.RemoveOpenReview(ctx, dbq.RemoveOpenReviewParams{CustomerID: uid(customerID), ProductID: pid})
	if err != nil {
		return fmt.Errorf("remove review: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
