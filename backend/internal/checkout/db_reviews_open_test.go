package checkout

import (
	"context"
	"errors"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// TestDBOpenReviews (00053): anyone signed in reviews a piece from its page; it waits, changes and goes like a buyer's
// review and shows without "Verified buyer". Someone who kept the piece is sent to their order, and reviewing it there
// takes the earlier review's place with its photo. Off unless NORAVE_DB_TESTS=1.
func TestDBOpenReviews(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	boot, _ := r.product(t, "ready", 2, 0)
	slug := r.q(t, r.catalog, `SELECT p.slug FROM catalog.products p JOIN catalog.variants v ON v.product_id = p.id WHERE v.id = $1::uuid`, boot)
	product := r.q(t, r.catalog, `SELECT product_id::text FROM catalog.variants WHERE id = $1::uuid`, boot)
	s := r.service()
	book := &Book{Service: s, Records: PGStore{Pool: r.pool}}
	words := "Beautifully made, the stitching is even all round."
	photo := testPhoto(t, 400, 300)

	// Someone who never bought it: written with a photo, it waits; changed it waits again; removed it is gone.
	visitor, _ := r.shopper(t, "open", map[string]int{})
	page, err := book.WriteOpenReview(ctx, visitor, slug, ReviewWrite{Stars: 4, Body: words, Photos: []string{photo}})
	if err != nil || page.Review == nil || page.Review.State != "waiting" || page.Review.Photos != 1 || page.KeptOrder != "" {
		t.Fatalf("written: %+v %v", page, err)
	}
	page, err = book.WriteOpenReview(ctx, visitor, slug, ReviewWrite{Stars: 5, Body: words, KeepPhotos: true})
	if err != nil || page.Review.Stars != 5 || page.Review.Photos != 1 {
		t.Fatalf("changed: %+v %v", page, err)
	}
	// A few words and five photos are enough (owner 11 Dec 2026, migration 00054); then back to one photo.
	five := []string{photo, photo, photo, photo, photo}
	if page, err = book.WriteOpenReview(ctx, visitor, slug, ReviewWrite{Stars: 5, Body: "Fab", Photos: five}); err != nil || page.Review.Photos != 5 {
		t.Fatalf("five photos: %+v %v", page, err)
	}
	if page, err = book.WriteOpenReview(ctx, visitor, slug, ReviewWrite{Stars: 5, Body: words, Photos: []string{photo}}); err != nil || page.Review.Photos != 1 {
		t.Fatalf("back to one photo: %+v %v", page, err)
	}
	// Shown by the team, the product page lists it without "Verified buyer" and without a size.
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.reviews SET state = 'shown' WHERE product_id = $1::uuid`, product); err != nil {
		t.Fatal(err)
	}
	rows, err := dbq.New(r.pool).ProductReviews(ctx, dbq.ProductReviewsParams{ProductID: uid(product), PageSize: 10})
	if err != nil || len(rows) != 1 || rows[0].Verified || rows[0].Size != "" {
		t.Fatalf("product page: %+v %v", rows, err)
	}
	if page, err = book.RemoveOpenReview(ctx, visitor, slug); err != nil || page.Review != nil {
		t.Fatalf("removed: %+v %v", page, err)
	}
	if _, err := book.RemoveOpenReview(ctx, visitor, slug); !errors.Is(err, ErrNotFound) {
		t.Fatalf("removed twice: %v", err)
	}
	if _, err := book.WriteOpenReview(ctx, visitor, "no-such-piece", ReviewWrite{Stars: 4, Body: words}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("a piece that is not sold: %v", err)
	}

	// A buyer reviews it from its page before it arrives; once kept, the page sends them to the order.
	tok, addr := r.shopper(t, "openbuyer", map[string]int{boot: 1})
	sum, err := s.Start(ctx, tok, "", "")
	if err != nil {
		t.Fatal(err)
	}
	w, err := s.Pay(ctx, tok, PayRequest{AddressID: addr, Key: "test-key-" + hexRand(8), Total: sum.Plan.TotalPaise})
	if err != nil {
		t.Fatal(err)
	}
	if d, err := s.Simulate(ctx, tok, SimulateRequest{ProviderOrderID: w.ProviderOrderID, Outcome: "paid"}); err != nil || !d.Paid {
		t.Fatalf("paid %+v %v", d, err)
	}
	if _, err := book.WriteOpenReview(ctx, tok, slug, ReviewWrite{Stars: 3, Body: words, Photos: []string{photo}}); err != nil {
		t.Fatalf("before it arrived: %v", err)
	}
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET status = 'delivered', delivered_at = now() WHERE number = $1`, w.OrderNumber); err != nil {
		t.Fatal(err)
	}
	if _, err := book.WriteOpenReview(ctx, tok, slug, ReviewWrite{Stars: 3, Body: words}); !errors.Is(err, ErrReviewAsBuyer) {
		t.Fatalf("a buyer wrote from the page: %v", err)
	}
	if page, err = book.OpenReview(ctx, tok, slug); err != nil || page.KeptOrder != w.OrderNumber || page.Review == nil {
		t.Fatalf("kept order: %+v %v", page, err)
	}
	// Written from the order, it takes the earlier review's place and keeps its photo.
	order, err := book.WriteReview(ctx, tok, w.OrderNumber, boot, ReviewWrite{Stars: 5, Body: words + " Even better in person.", KeepPhotos: true})
	if err != nil {
		t.Fatal(err)
	}
	for _, l := range order.Lines {
		if l.VariantID == boot && (l.Review == nil || l.Review.Stars != 5 || l.Review.Photos != 1 || l.Review.State != "waiting") {
			t.Fatalf("taken over: %+v", l.Review)
		}
	}
	if page, err = book.OpenReview(ctx, tok, slug); err != nil || page.Review != nil {
		t.Fatalf("the earlier review stayed: %+v %v", page, err)
	}
}
