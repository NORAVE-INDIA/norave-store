package checkout

import (
	"context"
	"errors"
	"testing"
	"time"
)

// TestDBReviews (Phase 8a): a buyer reviews only a piece delivered and kept; a change waits again and keeps or drops
// its photos as asked; the team's answer shows only on a shown review; another person cannot touch it; a piece that
// goes back shows as returned and cannot be reviewed; Remove takes it away; Track your order shows none of it.
// Off unless NORAVE_DB_TESTS=1.
func TestDBReviews(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	belt, _ := r.product(t, "ready", 2, 0)
	boot, _ := r.product(t, "ready", 2, 0)
	s := r.service()
	book := &Book{Service: s, Records: PGStore{Pool: r.pool}}
	tok, addr := r.shopper(t, "rev", map[string]int{belt: 1, boot: 1})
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
	line := func(p OrderPage, variant string) OrderPiece {
		for _, l := range p.Lines {
			if l.VariantID == variant {
				return l
			}
		}
		t.Fatalf("no line for %s", variant)
		return OrderPiece{}
	}
	words := "The leather is soft and the buckle closes cleanly."
	photo := testPhoto(t, 400, 300)

	// Not delivered yet: nothing to review.
	page, err := book.Order(ctx, tok, w.OrderNumber)
	if err != nil || line(page, belt).CanReview {
		t.Fatalf("a paid order offers a review: %v", err)
	}
	if _, err := book.WriteReview(ctx, tok, w.OrderNumber, belt, ReviewWrite{Stars: 5, Body: words}); !errors.Is(err, ErrCannotReview) {
		t.Fatalf("a review before delivery: %v", err)
	}
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.orders SET status = 'delivered', delivered_at = now() - interval '2 days' WHERE number = $1`, w.OrderNumber); err != nil {
		t.Fatal(err)
	}

	// Written with a photo: it waits for the team.
	page, err = book.WriteReview(ctx, tok, w.OrderNumber, belt, ReviewWrite{Stars: 4, Body: words, Photos: []string{photo}})
	if err != nil {
		t.Fatal(err)
	}
	if rv := line(page, belt).Review; rv == nil || rv.State != "waiting" || rv.Stars != 4 || rv.Photos != 1 || !line(page, belt).CanReview {
		t.Fatalf("written: %+v", rv)
	}
	// The team shows it and answers (the order's only review so far): the buyer sees both.
	if _, err := r.storeMg.Exec(ctx, `UPDATE commerce.reviews SET state = 'shown', reply = 'Thank you for wearing it.', replied_at = now()
	    WHERE order_id = (SELECT id FROM commerce.orders WHERE number = $1)`, w.OrderNumber); err != nil {
		t.Fatal(err)
	}
	page, _ = book.Order(ctx, tok, w.OrderNumber)
	if rv := line(page, belt).Review; rv == nil || rv.State != "shown" || rv.Reply != "Thank you for wearing it." {
		t.Fatalf("shown: %+v", rv)
	}
	// A change waits again and keeps its photo; the answer is kept but not shown while it waits.
	page, err = book.WriteReview(ctx, tok, w.OrderNumber, belt, ReviewWrite{Stars: 5, Body: words + " Still perfect.", KeepPhotos: true})
	if rv := line(page, belt).Review; err != nil || rv.State != "waiting" || rv.Stars != 5 || rv.Photos != 1 || rv.Reply != "" {
		t.Fatalf("changed: %+v %v", rv, err)
	}
	// Changed again without keeping them: the photo goes.
	page, err = book.WriteReview(ctx, tok, w.OrderNumber, belt, ReviewWrite{Stars: 5, Body: words})
	if rv := line(page, belt).Review; err != nil || rv.Photos != 0 {
		t.Fatalf("photos dropped: %+v %v", rv, err)
	}

	// The team (8b): a decision on a version it did not read is refused; approved without photos and answered, the
	// buyer sees it shown with the photos kept off and the reply; hidden for a reason, the buyer reads why and the
	// reply waits; shown again as it was (words only), the reply is back. A review that is not there answers not found.
	var reviewID string
	var seen time.Time
	if err := r.storeMg.QueryRow(ctx, `SELECT v.id::text, v.updated_at FROM commerce.reviews v JOIN commerce.order_lines l ON l.id = v.order_line_id
	    WHERE l.variant_id = $1 AND v.order_id = (SELECT id FROM commerce.orders WHERE number = $2)`, belt, w.OrderNumber).Scan(&reviewID, &seen); err != nil {
		t.Fatal(err)
	}
	actor := "mc:0190a5c4-0000-7000-8000-000000000001"
	if err := book.TeamReview(ctx, reviewID, "approve", ReviewDecision{Actor: actor, Seen: seen.Add(-time.Second)}); !errors.Is(err, ErrReviewChanged) {
		t.Fatalf("approved a version the team did not read: %v", err)
	}
	if err := book.TeamReview(ctx, reviewID, "approve_words", ReviewDecision{Actor: actor, Seen: seen}); err != nil {
		t.Fatal(err)
	}
	if err := book.TeamReview(ctx, reviewID, "reply", ReviewDecision{Actor: actor, Seen: seen.Add(-time.Second), Reply: "Thank you."}); !errors.Is(err, ErrReviewChanged) {
		t.Fatalf("replied to a version the team did not read: %v", err)
	}
	if err := book.TeamReview(ctx, reviewID, "reply", ReviewDecision{Actor: actor, Seen: seen, Reply: "Thank you,   for wearing it."}); err != nil {
		t.Fatal(err)
	}
	page, _ = book.Order(ctx, tok, w.OrderNumber)
	if rv := line(page, belt).Review; rv == nil || rv.State != "shown" || rv.PhotosShown || rv.Reply != "Thank you, for wearing it." {
		t.Fatalf("approved without photos: %+v", rv)
	}
	if err := book.TeamReview(ctx, reviewID, "hide", ReviewDecision{Actor: actor, Seen: seen, Reason: "personal"}); err != nil {
		t.Fatal(err)
	}
	page, _ = book.Order(ctx, tok, w.OrderNumber)
	if rv := line(page, belt).Review; rv == nil || rv.State != "hidden" || rv.Reason != hideWords["personal"] || rv.Reply != "" {
		t.Fatalf("hidden: %+v", rv)
	}
	if rv := line(page, belt).Review; rv.PhotosShown {
		t.Fatalf("hiding brought the withheld photos back: %+v", rv)
	}
	if err := book.TeamReview(ctx, reviewID, "approve_words", ReviewDecision{Actor: actor, Seen: seen}); err != nil {
		t.Fatal(err)
	}
	page, _ = book.Order(ctx, tok, w.OrderNumber)
	if rv := line(page, belt).Review; rv == nil || rv.State != "shown" || rv.PhotosShown || rv.Reply == "" {
		t.Fatalf("shown again as it was: %+v", rv)
	}
	if err := book.TeamReview(ctx, "0190a5c4-0000-7000-8000-0000000000ff", "approve", ReviewDecision{Actor: actor, Seen: seen}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("a missing review: %v", err)
	}

	// Someone else cannot write on this order, nor remove its review.
	other, _ := r.shopper(t, "rev2", map[string]int{belt: 1})
	if _, err := book.WriteReview(ctx, other, w.OrderNumber, belt, ReviewWrite{Stars: 1, Body: words}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another person wrote: %v", err)
	}
	if _, err := book.RemoveReview(ctx, other, w.OrderNumber, belt); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another person removed: %v", err)
	}

	// A piece reviewed and then sent back shows as returned and takes no change.
	if _, err := book.WriteReview(ctx, tok, w.OrderNumber, boot, ReviewWrite{Stars: 2, Body: "The heel came loose on the second day."}); err != nil {
		t.Fatal(err)
	}
	page, err = book.AskReturn(ctx, tok, w.OrderNumber, ReturnAsk{Lines: []ReturnAskLine{{VariantID: boot, Quantity: 1, Reason: "damaged"}}, Photos: []string{photo}})
	if err != nil {
		t.Fatal(err)
	}
	if l := line(page, boot); l.CanReview || l.Review == nil || l.Review.State != "returned" || l.Review.Reason == "" {
		t.Fatalf("returned piece: %+v %+v", l.CanReview, l.Review)
	}
	if _, err := book.WriteReview(ctx, tok, w.OrderNumber, boot, ReviewWrite{Stars: 1, Body: words}); !errors.Is(err, ErrCannotReview) {
		t.Fatalf("a review of a piece that went back: %v", err)
	}

	// Track your order shows no review.
	if tr, err := book.Track(ctx, TrackRequest{Number: w.OrderNumber, Email: r.tag + "-rev@account.invalid"}); err != nil ||
		line(tr, belt).Review != nil || line(tr, belt).CanReview {
		t.Fatalf("track shows a review: %v", err)
	}

	// Removed: gone, and a second remove finds nothing.
	page, err = book.RemoveReview(ctx, tok, w.OrderNumber, belt)
	if err != nil || line(page, belt).Review != nil || !line(page, belt).CanReview {
		t.Fatalf("removed: %+v %v", line(page, belt).Review, err)
	}
	if _, err := book.RemoveReview(ctx, tok, w.OrderNumber, belt); !errors.Is(err, ErrNotFound) {
		t.Fatalf("removed twice: %v", err)
	}
	if n := r.num(t, `SELECT count(*)::int FROM commerce.review_photos p JOIN commerce.reviews v ON v.id = p.review_id
	    WHERE v.order_id = (SELECT id FROM commerce.orders WHERE number = $1)`, w.OrderNumber); n != 0 {
		t.Fatalf("%d photos left behind", n)
	}
}
