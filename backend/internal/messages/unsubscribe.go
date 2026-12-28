package messages

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// ErrNoLink is an unsubscribe link that matches no email (wrong, cut short, or from a send that never went).
var ErrNoLink = errors.New("unsubscribe link not found")

// Unsub is what an unsubscribe link is for: the channel the email went out on and whether it is already done.
type Unsub struct {
	Channel  string `json:"channel"`
	ListKind string `json:"list_kind,omitempty"`
	Done     bool   `json:"done"`
}

// unsubWords are kept in the choice record with the no, as the person read them on the page or in their mail app.
var unsubWords = map[string]string{
	"offers":      "Unsubscribed from news and offers by the link in an email.",
	"new_batches": "Unsubscribed from new batch emails by the link in an email.",
	"list":        "Unsubscribed from this piece's emails by the link in an email.",
	"reviews":     "Unsubscribed from review requests by the link in an email.",
	"birthday":    "Stopped the birthday note by the link in an email. The birthday was taken off the account.",
}

// UnsubscribeInfo says what a link is for, for its page. Changes nothing (link scanners open links).
func (s *Service) UnsubscribeInfo(ctx context.Context, token string) (Unsub, error) {
	row, err := dbq.New(s.Pool).UnsubscribeFacts(ctx, HashToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return Unsub{}, ErrNoLink
	}
	if err != nil {
		return Unsub{}, fmt.Errorf("unsubscribe facts: %w", err)
	}
	return Unsub{Channel: row.Channel, ListKind: row.ListKind, Done: row.Done}, nil
}

// Unsubscribe turns off the yes the email went out on and records the no, in one step in the database
// (commerce.unsubscribe_email). Doing it twice changes nothing more.
func (s *Service) Unsubscribe(ctx context.Context, token string) (Unsub, error) {
	h := HashToken(token)
	info, err := dbq.New(s.Pool).UnsubscribeFacts(ctx, h)
	if errors.Is(err, pgx.ErrNoRows) {
		return Unsub{}, ErrNoLink
	}
	if err != nil {
		return Unsub{}, fmt.Errorf("unsubscribe facts: %w", err)
	}
	channel, err := dbq.New(s.Pool).UnsubscribeEmail(ctx, dbq.UnsubscribeEmailParams{UnsubHash: h, Words: unsubWords[info.Channel]})
	if err != nil {
		return Unsub{}, fmt.Errorf("unsubscribe: %w", err)
	}
	if channel == "" {
		return Unsub{}, ErrNoLink
	}
	if !info.Done {
		slog.InfoContext(ctx, "A shopper unsubscribed by the link in a campaign email", "channel", channel)
	}
	return Unsub{Channel: channel, ListKind: info.ListKind, Done: true}, nil
}
