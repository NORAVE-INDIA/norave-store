package checkout

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image/jpeg"
	"log/slog"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/text/unicode/norm"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Reviews (Phase 8, step 8a; account plan item 8): the buyer of a delivered piece they kept writes one review on it,
// with stars, words and up to 5 photos, changes it (it waits for the team again) or removes it. Nothing shows on the
// store until Mission Control approves it (8b). Plan: norave-workspace/08-strategy/tech/PHASE-8-REVIEWS-PLAN.md.

const (
	// MaxReviewPhotos is how many photos one review takes (5, owner 11 Dec 2026).
	MaxReviewPhotos = 5
	// MinReviewLetters bounds the words from below, counted after the spaces are tidied: only enough to be words
	// (owner 11 Dec 2026, from 20). The page never names it.
	MinReviewLetters = 3
	// MaxReviewLetters bounds the words from above.
	MaxReviewLetters = 1000
	// reviewsPerHour is how many times one person writes or changes a review in an hour.
	reviewsPerHour = 10
)

var (
	// ErrReviewWords means the words are too short or too long.
	ErrReviewWords = errors.New("checkout: review words too short or too long")
	// ErrCannotReview means the piece is not one the shopper kept: not delivered, or it went back.
	ErrCannotReview = errors.New("checkout: this piece cannot be reviewed")
	// ErrPieceNotSold means the piece is no longer on the store, so a review of it has no page to show on.
	ErrPieceNotSold = errors.New("checkout: the piece is no longer sold")
	// ErrFitNotAsked means a fit answer came for a review that has none: not a buyer's, or a piece without sizes.
	ErrFitNotAsked = errors.New("checkout: no fit answer for this review")
	// ErrTooManyReviews means the hour's reviews are used up.
	ErrTooManyReviews = errors.New("checkout: too many reviews this hour")
)

// ReviewWrite is Write a review as the page sends it: stars, words and new photos (base64 JPEGs). KeepPhotos keeps
// the photos sent before when no new ones come; new ones always replace them.
type ReviewWrite struct {
	Stars int    `json:"stars"`
	Body  string `json:"body" validate:"max=4000"`
	// Five photos must fit the 1 MB a request may carry, so each is sent smaller than a return's (135 KB of JPEG).
	Photos     []string `json:"photos" validate:"max=5,dive,max=184320"`
	KeepPhotos bool     `json:"keep_photos"`
	// Fit is how a piece with sizes fitted (U5): small, true (to size) or large; "" for no answer.
	Fit string `json:"fit" validate:"max=10"`
}

// LineReview is a piece's review as its buyer sees it on the order page.
type LineReview struct {
	Stars int    `json:"stars"`
	Body  string `json:"body"`
	// Fit is how it fitted, "" for no answer (U5).
	Fit string `json:"fit"`
	// State is waiting, shown, hidden, or returned (the piece went back, so it is not shown whatever the team said).
	State string `json:"state"`
	// Reason is why it is not shown, in words the buyer reads.
	Reason string `json:"reason,omitempty"`
	Photos int    `json:"photos"`
	// PhotosShown is false when the team showed the words without the photos.
	PhotosShown bool      `json:"photos_shown"`
	Reply       string    `json:"reply,omitempty"`
	WrittenAt   time.Time `json:"written_at"`
}

// hideWords is why the team took a review off, as the published review rules say it.
var hideWords = map[string]string{
	"abuse":       "It uses words our review rules do not allow.",
	"personal":    "It shares personal details, which we keep off the store.",
	"off_topic":   "It is about something other than the piece.",
	"advertising": "It points to another shop or offer.",
}

const returnedWords = "The piece went back to us, so its review is not shown."

// reviewState is a review's state and why it is not shown, as its buyer reads them; a piece that went back is never
// shown, whatever the team decided.
func reviewState(state, reason string, wentBack bool) (string, string) {
	if wentBack {
		return "returned", returnedWords
	}
	if state == "hidden" {
		return state, hideWords[reason]
	}
	return state, ""
}

var (
	spacesRe   = regexp.MustCompile(`[ \t]+`)
	newlinesRe = regexp.MustCompile(`\n{3,}`)
)

// cleanWords tidies what the buyer typed, in any language: plain text, one space between words, at most one empty line
// between paragraphs, no invisible or control characters except the joiners inside joined emoji and Indian letters.
// The frontend mirrors it in lib/clean-words.ts.
func cleanWords(s string) string {
	// An accent typed as its own sign joins its letter (NFC), so the gift card prints it in place and both sides count alike.
	s = norm.NFC.String(s)
	s = strings.ReplaceAll(strings.ReplaceAll(s, "\r\n", "\n"), "\r", "\n")
	s = strings.Map(func(r rune) rune {
		switch {
		case r == '\n' || r == '\t', isJoiner(r):
			return r
		case unicode.IsControl(r), unicode.Is(unicode.Cf, r):
			return -1
		}
		return r
	}, s)
	lines := strings.Split(s, "\n")
	for i, l := range lines {
		lines[i] = strings.TrimFunc(spacesRe.ReplaceAllString(l, " "), func(r rune) bool { return unicode.IsSpace(r) || isJoiner(r) })
	}
	return strings.TrimSpace(newlinesRe.ReplaceAllString(strings.Join(lines, "\n"), "\n\n"))
}

// isJoiner is the zero width joiner or non joiner: invisible, but it holds joined emoji (a family, a profession) and
// some Indian letters together, so it stays inside words and goes only at a line's ends.
func isJoiner(r rune) bool { return r == '\u200c' || r == '\u200d' }

// reviewPhoto is one photo as kept: a JPEG that really decodes, saved again from its pixels so nothing hidden in the
// file (the place it was taken, the phone) is kept, because once approved it is public.
func reviewPhoto(s string) ([]byte, bool) {
	b, ok := returnPhoto(s)
	if !ok {
		return nil, false
	}
	img, err := jpeg.Decode(bytes.NewReader(b))
	if err != nil {
		return nil, false
	}
	// The page made it fit already; saved again it can come out a little larger, so a lower quality is tried then.
	for _, quality := range []int{82, 70, 58} {
		var out bytes.Buffer
		if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: quality}); err != nil {
			return nil, false
		}
		if out.Len() <= MaxPhotoBytes {
			return out.Bytes(), out.Len() >= 100
		}
	}
	return nil, false
}

// fitAnswers are the fit answers a review may carry; "" is none.
var fitAnswers = map[string]bool{"": true, "small": true, "true": true, "large": true}

// checkReview checks a review before the order is read.
func checkReview(w ReviewWrite) (int16, string, [][]byte, error) {
	if w.Stars < 1 || w.Stars > 5 || len(w.Photos) > MaxReviewPhotos || !fitAnswers[w.Fit] {
		return 0, "", nil, ErrBadRequest
	}
	body := cleanWords(w.Body)
	if n := utf8.RuneCountInString(body); n < MinReviewLetters || n > MaxReviewLetters {
		return 0, "", nil, ErrReviewWords
	}
	photos := make([][]byte, 0, len(w.Photos))
	for _, p := range w.Photos {
		b, ok := reviewPhoto(p)
		if !ok {
			return 0, "", nil, ErrBadPhoto
		}
		photos = append(photos, b)
	}
	return int16(w.Stars), body, photos, nil
}

// WriteReview writes or changes the shopper's review of one piece of their own order and answers the order as it is
// now. The piece is named by its variant, as the order page knows it.
func (b *Book) WriteReview(ctx context.Context, token, number, variant string, w ReviewWrite) (OrderPage, error) {
	stars, body, photos, err := checkReview(w)
	if err != nil {
		return OrderPage{}, err
	}
	if !uuidRe.MatchString(variant) {
		return OrderPage{}, ErrNotFound
	}
	sh, id, number, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return OrderPage{}, err
	}
	if !account.NameOK(sh.Name) {
		return OrderPage{}, ErrNameNeeded
	}
	if err := b.Records.WriteReview(ctx, id, sh.CustomerID, variant, stars, body, w.Fit, photos, w.KeepPhotos); err != nil {
		return OrderPage{}, err
	}
	slog.InfoContext(ctx, "A buyer wrote a review", "order", number, "stars", stars, "fit", w.Fit, "photos", len(photos))
	if b.Changed != nil {
		b.Changed(ctx, id)
	}
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// RemoveReview removes the shopper's own review of one piece: it leaves the store at once and is kept nowhere.
func (b *Book) RemoveReview(ctx context.Context, token, number, variant string) (OrderPage, error) {
	if !uuidRe.MatchString(variant) {
		return OrderPage{}, ErrNotFound
	}
	sh, id, number, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return OrderPage{}, err
	}
	if err := b.Records.RemoveReview(ctx, id, sh.CustomerID, variant); err != nil {
		return OrderPage{}, err
	}
	slog.InfoContext(ctx, "A buyer removed their review", "order", number)
	if b.Changed != nil {
		b.Changed(ctx, id)
	}
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// lineOf is one piece of an order by its variant.
func lineOf(lines []dbq.ReviewLinesRow, variant string) (dbq.ReviewLinesRow, bool) {
	for _, l := range lines {
		if idOf(l.VariantID) == variant {
			return l, true
		}
	}
	return dbq.ReviewLinesRow{}, false
}

// underReviewLimit says the person may write once more this hour, or ErrTooManyReviews.
func underReviewLimit(ctx context.Context, q *dbq.Queries, customerID string) error {
	n, err := q.ReviewWritesLastHour(ctx, uid(customerID))
	if err != nil {
		return fmt.Errorf("count reviews: %w", err)
	}
	if n >= reviewsPerHour {
		return ErrTooManyReviews
	}
	return nil
}

// savePhotos puts a review's new photos in place of its old ones; none sent with keepPhotos keeps the old ones.
func savePhotos(ctx context.Context, q *dbq.Queries, id pgtype.UUID, photos [][]byte, keepPhotos bool) error {
	if len(photos) == 0 && keepPhotos {
		return nil
	}
	if err := q.DropReviewPhotos(ctx, id); err != nil {
		return fmt.Errorf("drop review photos: %w", err)
	}
	for i, p := range photos {
		if err := q.AddReviewPhoto(ctx, dbq.AddReviewPhotoParams{ReviewID: id, Position: int16(i + 1), Image: p}); err != nil {
			return fmt.Errorf("add review photo: %w", err)
		}
	}
	return nil
}

// WriteReview implements Records: the hour's limit, a piece the shopper kept, then the review and its photos in one
// transaction. A review the shopper wrote of the piece from its page before (00053) becomes this one.
func (s PGStore) WriteReview(ctx context.Context, orderID, customerID, variant string, stars int16, body, fit string, photos [][]byte, keepPhotos bool) error {
	return s.inTx(ctx, func(q *dbq.Queries) error {
		if err := underReviewLimit(ctx, q, customerID); err != nil {
			return err
		}
		lines, err := q.ReviewLines(ctx, uid(orderID))
		if err != nil {
			return fmt.Errorf("read order lines: %w", err)
		}
		l, ok := lineOf(lines, variant)
		if !ok {
			return ErrNotFound
		}
		if !l.Delivered || l.InReturn {
			return ErrCannotReview
		}
		if !l.ProductID.Valid {
			return ErrPieceNotSold
		}
		if fit != "" && l.Size == "" {
			return ErrFitNotAsked
		}
		if err := q.AdoptOpenReview(ctx, dbq.AdoptOpenReviewParams{OrderLineID: l.ID, OrderID: uid(orderID), CustomerID: uid(customerID),
			ProductID: l.ProductID}); err != nil {
			return fmt.Errorf("take over earlier review: %w", err)
		}
		id, err := q.WriteReview(ctx, dbq.WriteReviewParams{OrderLineID: l.ID, OrderID: uid(orderID), CustomerID: uid(customerID),
			ProductID: l.ProductID, Stars: stars, Body: body, Fit: fit})
		if errors.Is(err, pgx.ErrNoRows) { // the line's review is someone else's: never, as the order is the shopper's
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("write review: %w", err)
		}
		if err := q.NoteReviewWrite(ctx, uid(customerID)); err != nil {
			return fmt.Errorf("note review write: %w", err)
		}
		return savePhotos(ctx, q, id, photos, keepPhotos)
	})
}

// RemoveReview implements Records; a piece with no review answers not found.
func (s PGStore) RemoveReview(ctx context.Context, orderID, customerID, variant string) error {
	lines, err := s.q().ReviewLines(ctx, uid(orderID))
	if err != nil {
		return fmt.Errorf("read order lines: %w", err)
	}
	l, ok := lineOf(lines, variant)
	if !ok || !l.ReviewID.Valid {
		return ErrNotFound
	}
	n, err := s.q().RemoveReview(ctx, dbq.RemoveReviewParams{OrderLineID: l.ID, CustomerID: uid(customerID)})
	if err != nil {
		return fmt.Errorf("remove review: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// reviewsOf fills each piece's review and whether it may be written or changed: a piece the shopper kept.
func (s PGStore) reviewsOf(ctx context.Context, orderID string, page *OrderPage) error {
	lines, err := s.q().ReviewLines(ctx, uid(orderID))
	if err != nil {
		return fmt.Errorf("read reviews: %w", err)
	}
	for i := range page.Lines {
		p := &page.Lines[i]
		l, ok := lineOf(lines, p.VariantID)
		if !ok {
			continue
		}
		wentBack := !l.Delivered || l.InReturn
		p.CanReview = !wentBack && l.ProductID.Valid
		if !l.ReviewID.Valid {
			continue
		}
		state, reason := reviewState(deref(l.State), deref(l.HideReason), wentBack)
		p.Review = &LineReview{Stars: int(derefInt16(l.Stars)), Body: deref(l.Body), Fit: deref(l.Fit), State: state, Reason: reason, Photos: int(l.Photos),
			PhotosShown: l.PhotosShown == nil || *l.PhotosShown, WrittenAt: l.WrittenAt.Time}
		if state == "shown" {
			p.Review.Reply = deref(l.Reply)
		}
	}
	return nil
}

func derefInt16(p *int16) int16 {
	if p == nil {
		return 0
	}
	return *p
}
