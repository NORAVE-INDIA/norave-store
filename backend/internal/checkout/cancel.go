package checkout

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Cancellation requests (S10a1-2, owner choice 2 Dec 2026; until dispatch since S11b). Cancel order on the shopper's
// own page asks to cancel a paid or packed order: it cannot be packed or dispatched while the request is open, the
// shopper is emailed that we have it, and the team is alerted by Mission Control. Then one of:
//   - an owner or admin accepts it in Mission Control (its Cancel and refund), and the full refund goes;
//   - the team marks that the shopper kept the order, or the shopper taps Keep my order, and it goes ahead;
//   - nobody acts for AcceptAfter, and it is accepted by itself (here on a paid order; Mission Control's worker on a
//     packed one, which holds an invoice and numbered pieces), so a full refund before dispatch always holds.

// AcceptAfter is how long a request waits for the team before the store accepts it by itself.
const AcceptAfter = 24 * time.Hour

// ErrCannotCancel means the order has left us (or was cancelled), so the shopper can no longer cancel it.
var ErrCannotCancel = errors.New("checkout: this order can no longer be cancelled")

// cancelReasons are the reasons a shopper may pick, by key. Giving none is fine.
var cancelReasons = map[string]string{
	"changed_mind":    "Changed my mind",
	"wrong_size":      "Ordered the wrong size",
	"found_elsewhere": "Found it elsewhere",
	"too_long":        "It takes too long",
}

// CancelRequest is Cancel order: an optional reason key from cancelReasons, or "other" with the shopper's own words.
type CancelRequest struct {
	Reason string `json:"reason" validate:"max=40"`
	Words  string `json:"words" validate:"max=1000"`
}

// MaxReasonWords is the longest reason a shopper may write in their own words.
const MaxReasonWords = 200

// DueCancel is an open request the sweep settles.
type DueCancel struct {
	OrderID, Reason, Status string
}

// reasonOf is the shopper's reason in words, "" for none; false when the key is not on the list, or "other" comes
// without words of its own or with more than MaxReasonWords letters. Their words are kept on one plain line.
func reasonOf(key, words string) (string, bool) {
	switch key {
	case "":
		return "", true
	case "other":
		words = strings.Join(strings.Fields(strings.Map(func(r rune) rune {
			if unicode.IsControl(r) {
				return ' '
			}
			return r
		}, words)), " ")
		return words, words != "" && utf8.RuneCountInString(words) <= MaxReasonWords
	}
	why, ok := cancelReasons[key]
	return why, ok
}

// acceptNote is what the order's history and the refund say when the store accepts a request by itself.
func acceptNote(reason string) string {
	note := "Cancelled at the shopper's request, accepted after 24 hours"
	if reason != "" {
		note += ": " + reason
	}
	return note
}

// Cancel asks to cancel one of the shopper's own orders and answers the order as it is now. A second tap while the
// request is open changes nothing and sends no second email.
func (b *Book) Cancel(ctx context.Context, token, number string, req CancelRequest) (OrderPage, error) {
	why, ok := reasonOf(req.Reason, req.Words)
	if !ok {
		return OrderPage{}, ErrBadRequest
	}
	sh, id, number, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return OrderPage{}, err
	}
	opened, err := b.Store.OpenCancelRequest(ctx, id, why)
	if err != nil {
		return OrderPage{}, err
	}
	if opened {
		slog.InfoContext(ctx, fmt.Sprintf("Order %s: the shopper asked to cancel", number), "reason", why)
		b.notify(ctx, id, MailCancelRequested)
	}
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// Keep withdraws the shopper's own request: the order goes ahead. Nothing open is fine.
func (b *Book) Keep(ctx context.Context, token, number string) (OrderPage, error) {
	sh, id, number, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return OrderPage{}, err
	}
	kept, err := b.Store.CloseCancelRequest(ctx, id, "kept", "shopper", "")
	if err != nil {
		return OrderPage{}, err
	}
	if kept {
		slog.InfoContext(ctx, fmt.Sprintf("Order %s: the shopper kept the order", number))
		b.notify(ctx, id, MailKept)
	}
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// ownOrder finds one of the shopper's own paid orders by number: the shopper, its id and the clean number.
func (b *Book) ownOrder(ctx context.Context, token, number string) (Shopper, string, string, error) {
	number = strings.ToUpper(strings.TrimSpace(number))
	if !numberRe.MatchString(number) {
		return Shopper{}, "", "", ErrNotFound
	}
	sh, _, err := b.shopper(ctx, token)
	if err != nil {
		return Shopper{}, "", "", err
	}
	id, _, err := b.Records.OrderState(ctx, number, sh.CustomerID)
	return sh, id, number, err
}

// Room is the live room an open order page joins (S12g-2b).
type Room struct {
	Room string `json:"room"`
}

// LiveRoom is the room of one of the shopper's own orders, "order-<id>", where every change to it is announced. It is
// asked only by the store's edge, with the shopper's own session, so nobody joins another shopper's order.
func (b *Book) LiveRoom(ctx context.Context, token, number string) (Room, error) {
	_, id, _, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return Room{}, err
	}
	return Room{Room: OrderRoom(id)}, nil
}

// LiveRoomByLink is the room of the order a tracking link opens (Phase 1), so the page the On its way email opens
// moves by itself too. The link's own key is the proof, as it is for reading the page; nothing else is answered.
func (b *Book) LiveRoomByLink(ctx context.Context, number, key string) (Room, error) {
	number = strings.ToUpper(strings.TrimSpace(number))
	if !numberRe.MatchString(number) || !trackKeyRe.MatchString(key) {
		return Room{}, ErrNotFound
	}
	id, err := b.Records.OrderIDByLink(ctx, number, key)
	if err != nil {
		return Room{}, err
	}
	return Room{Room: OrderRoom(id)}, nil
}

// OrderRoom is the name of an order's live room.
func OrderRoom(orderID string) string { return "order-" + orderID }

// KeepForTeam is Mission Control's "The shopper kept the order", after the team spoke with them. Actor is "mc:" and
// the staff id, note what was agreed. Nothing open answers false and sends nothing.
func (s *Service) KeepForTeam(ctx context.Context, orderID, actor, note string) (bool, error) {
	note = strings.TrimSpace(note)
	if !uuidRe.MatchString(orderID) || !actorRe.MatchString(actor) || len(note) > 300 {
		return false, ErrBadRequest
	}
	kept, err := s.Store.CloseCancelRequest(ctx, orderID, "kept", actor, note)
	if err != nil {
		return false, err
	}
	if kept {
		s.notify(ctx, orderID, MailKept)
	}
	return kept, nil
}

// acceptDue settles the open requests the team has not: asked AcceptAfter ago on a paid order, it is accepted and
// refunded in full; on an order cancelled meanwhile, it is closed as accepted. A request on an order packed in a
// race stays open for the team, who see it in Mission Control. Answers how many it accepted.
func (s *Service) acceptDue(ctx context.Context) (int, error) {
	due, err := s.Store.DueCancelRequests(ctx, s.now().Add(-AcceptAfter))
	if err != nil {
		return 0, err
	}
	n := 0
	var errs []error
	for _, d := range due {
		switch d.Status {
		case "paid":
			// Under the order's lock: a request kept a moment ago is left alone. Once cancelled here, the refund
			// below (or the sweep's resend of a stuck refund) sends the money.
			ok, err := s.Store.CancelRequested(ctx, d.OrderID, acceptNote(d.Reason))
			if err != nil {
				errs = append(errs, fmt.Errorf("accept the request on %s: %w", d.OrderID, err))
				continue
			}
			if !ok {
				continue
			}
			if _, err := s.Refund(ctx, d.OrderID, acceptNote(d.Reason), "store"); err != nil && !errors.Is(err, ErrRefundNotReady) {
				errs = append(errs, fmt.Errorf("accept the request on %s: %w", d.OrderID, err))
				continue
			}
			n++
		case "cancelled", "refunded":
			if _, err := s.Store.CloseCancelRequest(ctx, d.OrderID, "accepted", "store", ""); err != nil {
				errs = append(errs, fmt.Errorf("close the request on %s: %w", d.OrderID, err))
			}
		}
	}
	return n, errors.Join(errs...)
}
