package checkout

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Reviews, the team's side (Phase 8, step 8b): Mission Control approves a review (with or without its photos), hides
// it for a reason from the published rules, shows a hidden one again (approve), and writes, changes or removes the one
// reply. Each through this signed call, as the store owns the review.

// maxReplyLetters bounds NORAVÉ's reply, as the table does.
const maxReplyLetters = 600

// ErrReviewChanged means the buyer changed the review after the team read it, so the decision waits for a fresh look.
var ErrReviewChanged = errors.New("checkout: the review changed since the team read it")

// ReviewDecision is Mission Control's answer on one review: who, the reason to hide, the reply, and when the buyer
// last wrote the version the team read (every answer carries it, a reply too).
type ReviewDecision struct {
	Actor  string    `json:"actor" validate:"required"`
	Reason string    `json:"reason" validate:"max=40"`
	Reply  string    `json:"reply" validate:"max=2400"`
	Seen   time.Time `json:"seen"`
}

// teamReview is a checked decision: the state, reason and photos for a decision, or the reply.
type teamReview struct {
	state, reason string
	photos        bool
	reply         string
	isReply       bool
}

// checkTeamReview checks a decision before the review is read.
func checkTeamReview(action string, d ReviewDecision) (teamReview, error) {
	if !actorRe.MatchString(d.Actor) || d.Seen.IsZero() {
		return teamReview{}, ErrBadRequest
	}
	if action == "reply" {
		reply := cleanWords(d.Reply)
		if utf8.RuneCountInString(reply) > maxReplyLetters {
			return teamReview{}, ErrBadRequest
		}
		return teamReview{reply: reply, isReply: true}, nil
	}
	switch action {
	case "approve":
		return teamReview{state: "shown", photos: true}, nil
	case "approve_words":
		return teamReview{state: "shown"}, nil
	case "hide":
		if _, ok := hideWords[d.Reason]; !ok {
			return teamReview{}, ErrBadRequest
		}
		// The photos stay as they were chosen (DecideReview keeps them on hide), so Show again can bring it back as it was.
		return teamReview{state: "hidden", reason: d.Reason}, nil
	}
	return teamReview{}, ErrBadRequest
}

// TeamReview is Mission Control's decision or reply on one review; the buyer's order page follows at once.
func (b *Book) TeamReview(ctx context.Context, reviewID, action string, d ReviewDecision) error {
	if !uuidRe.MatchString(reviewID) {
		return ErrNotFound
	}
	t, err := checkTeamReview(action, d)
	if err != nil {
		return err
	}
	orderID, err := b.Records.TeamReview(ctx, reviewID, t, d.Actor, d.Seen)
	if err != nil {
		return err
	}
	slog.InfoContext(ctx, "The team answered a review", "step", action)
	// A review written from a piece's page (00053) has no order page to follow.
	if b.Changed != nil && orderID != "" {
		b.Changed(ctx, orderID)
	}
	return nil
}

// TeamReview implements Records: the review held, the version the team read checked, then the decision or the reply.
func (s PGStore) TeamReview(ctx context.Context, reviewID string, t teamReview, actor string, seen time.Time) (string, error) {
	var orderID string
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		r, err := q.ReviewForTeam(ctx, uid(reviewID))
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("read review: %w", err)
		}
		if r.OrderID.Valid {
			orderID = idOf(r.OrderID)
		}
		if !r.UpdatedAt.Time.Equal(seen) {
			return ErrReviewChanged
		}
		if t.isReply {
			return q.ReplyToReview(ctx, dbq.ReplyToReviewParams{ID: r.ID, Reply: t.reply})
		}
		return q.DecideReview(ctx, dbq.DecideReviewParams{ID: r.ID, State: t.state, HideReason: t.reason, PhotosShown: t.photos, Actor: actor})
	})
	return orderID, err
}
