package checkout

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"image/jpeg"
	"log/slog"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Return or exchange (Phase 5b1, PHASE-5B-RETURNS-PLAN.md). On a delivered order, until the end of the seventh day
// after delivery (IST), the owner picks pieces and for each says why: damaged, the wrong piece, or another size.
// Damaged and wrong need 1 to 4 photos; another size holds the size asked for at once, for up to 21 days, while the
// piece comes back. One request at a time per order, each piece once. Mission Control takes it from there (5b2 on).

// MailReturnAsked is the email that confirms a request, sent like the order emails.
const MailReturnAsked = "return_asked"

// MailReturnRefused tells the shopper the team refused their request, in the team's words (5b2).
const MailReturnRefused = "return_refused"

// MailReturnPickup tells the shopper the courier, the pickup day and the tracking number of their return (5b3).
const MailReturnPickup = "return_pickup"

// MaxRefuseReason is the most letters the team's reason for a refusal takes (the column's limit).
const MaxRefuseReason = 500

const (
	// MaxReturnPhotos is how many photos one request takes.
	MaxReturnPhotos = 4
	// MaxPhotoBytes is the largest photo kept; the page makes each one smaller before it is sent.
	MaxPhotoBytes = 180 << 10
	// returnDays are the days after delivery a request can be made, to the end of the last day IST.
	returnDays = 7
)

var (
	// ErrReturnClosed means the order is not delivered or its 7 days have passed.
	ErrReturnClosed = errors.New("checkout: returns are closed for this order")
	// ErrReturnOpen means the order already has a request in progress.
	ErrReturnOpen = errors.New("checkout: a return is in progress")
	// ErrPhotosNeeded means a damaged or wrong piece came without a photo.
	ErrPhotosNeeded = errors.New("checkout: photos are needed")
	// ErrBadPhoto means a photo is not a JPEG that decodes, or is too large.
	ErrBadPhoto = errors.New("checkout: a photo could not be read")
	// ErrSizeGone means the size asked for was taken before it could be held.
	ErrSizeGone = errors.New("checkout: the size is gone")
	// ErrCannotCallOff means the request has moved on (or was never there), so the shopper cannot call it off.
	ErrCannotCallOff = errors.New("checkout: the request cannot be called off")
	// ErrReturnMoved means the request no longer waits for the team's answer: answered, called off or not there.
	ErrReturnMoved = errors.New("checkout: the request is not waiting for an answer")
	// ErrPickupMoved means the request is not approved and waiting for its pickup (or has another tracking number).
	ErrPickupMoved = errors.New("checkout: the request is not waiting for a pickup")
)

var returnNumberRe = regexp.MustCompile(`^R-[0-9]{1,9}$`)

// ReturnAsk is Return or exchange as the page sends it: the pieces and the photos, base64 JPEGs.
type ReturnAsk struct {
	Lines  []ReturnAskLine `json:"lines" validate:"required,min=1,max=10,dive"`
	Photos []string        `json:"photos" validate:"max=4,dive,max=245760"`
}

// ReturnAskLine is one piece: the line by its size, how many, why, and for another size the size wanted.
type ReturnAskLine struct {
	VariantID    string `json:"variant_id" validate:"required,uuid"`
	Quantity     int    `json:"quantity" validate:"min=1,max=10"`
	Reason       string `json:"reason" validate:"required,oneof=damaged wrong size"`
	NewVariantID string `json:"new_variant_id" validate:"omitempty,uuid"`
}

// ReturnRequest is one request on the order page: its number, step, the team's reason when refused, and pieces.
type ReturnRequest struct {
	Number       string        `json:"number"`
	State        string        `json:"state"`
	RefuseReason string        `json:"refuse_reason"`
	AskedAt      time.Time     `json:"asked_at"`
	ClosedAt     *time.Time    `json:"closed_at"`
	Photos       int           `json:"photos"`
	Lines        []ReturnPiece `json:"lines"`
	// The pickup once it is booked (5b3): the courier, its tracking number and the day it comes, when known.
	PickupCourier  string  `json:"pickup_courier"`
	PickupTracking string  `json:"pickup_tracking"`
	PickupOn       *string `json:"pickup_on"` // "2026-12-11"
	// Once settled (5b5): why a piece was sent back, the exchange order's number, and the refund's step.
	SendBackReason string `json:"send_back_reason"`
	ExchangeNumber string `json:"exchange_number"`
	Refund         string `json:"refund"`
}

// ReturnPiece is one piece of a request as the shopper sees it.
type ReturnPiece struct {
	Name     string `json:"name"`
	Size     string `json:"size"`
	Quantity int    `json:"quantity"`
	Reason   string `json:"reason"`
	NewSize  string `json:"new_size"`
	// Outcome once settled (5b5): refund, new_size or send_back; "" before. RefundPaise is this piece's refund.
	Outcome     string `json:"outcome"`
	RefundPaise int64  `json:"refund_paise"`
}

// SizeChoice is another size of a piece the shopper may exchange for; only sizes free now can be chosen.
type SizeChoice struct {
	VariantID string `json:"variant_id"`
	Size      string `json:"size"`
	Available bool   `json:"available"`
}

// returnLine is a checked piece of a request, ready to write.
type returnLine struct {
	VariantID, NewVariantID, Reason string
	Quantity                        int32
}

// returnUntil is when a delivered order's requests close: the start of the eighth day after delivery, IST.
func returnUntil(delivered time.Time) time.Time {
	d := delivered.In(ist)
	return time.Date(d.Year(), d.Month(), d.Day()+returnDays+1, 0, 0, 0, 0, ist)
}

// returnPhoto is one photo as kept: a JPEG of sensible size that really decodes, whatever the page claimed.
func returnPhoto(s string) ([]byte, bool) {
	b, err := base64.StdEncoding.DecodeString(s)
	if err != nil || len(b) < 100 || len(b) > MaxPhotoBytes {
		return nil, false
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(b))
	if err != nil || cfg.Width < 64 || cfg.Height < 64 || cfg.Width > 2048 || cfg.Height > 2048 {
		return nil, false
	}
	if _, err := jpeg.Decode(bytes.NewReader(b)); err != nil {
		return nil, false
	}
	return b, true
}

// checkAsk checks a request before the order is read: each piece once, a new size only for another size and never
// asked twice, and photos when a piece is damaged or wrong.
func checkAsk(req ReturnAsk) ([]returnLine, [][]byte, error) {
	if len(req.Lines) == 0 || len(req.Lines) > 10 || len(req.Photos) > MaxReturnPhotos {
		return nil, nil, ErrBadRequest
	}
	lines := make([]returnLine, 0, len(req.Lines))
	seen, sizes := map[string]bool{}, map[string]bool{}
	needPhotos := false
	for _, l := range req.Lines {
		v, nv := strings.ToLower(l.VariantID), strings.ToLower(l.NewVariantID)
		if !uuidRe.MatchString(v) || (nv != "" && !uuidRe.MatchString(nv)) || l.Quantity < 1 || l.Quantity > 10 ||
			(l.Reason != "damaged" && l.Reason != "wrong" && l.Reason != "size") {
			return nil, nil, ErrBadRequest
		}
		if seen[v] || (l.Reason == "size") != (nv != "") || (nv != "" && (nv == v || sizes[nv])) {
			return nil, nil, ErrBadRequest
		}
		seen[v] = true
		if nv != "" {
			sizes[nv] = true
		}
		needPhotos = needPhotos || l.Reason != "size"
		lines = append(lines, returnLine{VariantID: v, NewVariantID: nv, Reason: l.Reason, Quantity: int32(l.Quantity)}) // 1 to 10, checked above
	}
	if needPhotos && len(req.Photos) == 0 {
		return nil, nil, ErrPhotosNeeded
	}
	photos := make([][]byte, 0, len(req.Photos))
	for _, p := range req.Photos {
		b, ok := returnPhoto(p)
		if !ok {
			return nil, nil, ErrBadPhoto
		}
		photos = append(photos, b)
	}
	return lines, photos, nil
}

// AskReturn makes a request on one of the shopper's own delivered orders and answers the order as it is now.
func (b *Book) AskReturn(ctx context.Context, token, number string, req ReturnAsk) (OrderPage, error) {
	lines, photos, err := checkAsk(req)
	if err != nil {
		return OrderPage{}, err
	}
	sh, id, number, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return OrderPage{}, err
	}
	ret, err := b.Records.AskReturn(ctx, id, lines, photos)
	if err != nil {
		return OrderPage{}, err
	}
	slog.InfoContext(ctx, "Return or exchange asked on an order", "return", ret, "order", number, "pieces", len(lines), "photos", len(photos))
	b.notify(ctx, id, MailReturnAsked)
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// CallOffReturn calls off the shopper's own request while no pickup is booked; held sizes go back on sale.
func (b *Book) CallOffReturn(ctx context.Context, token, number, ret string) (OrderPage, error) {
	ret = strings.ToUpper(strings.TrimSpace(ret))
	if !returnNumberRe.MatchString(ret) {
		return OrderPage{}, ErrNotFound
	}
	sh, id, number, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return OrderPage{}, err
	}
	if err := b.Records.CallOffReturn(ctx, id, ret); err != nil {
		return OrderPage{}, err
	}
	slog.InfoContext(ctx, "The shopper called off a return or exchange", "return", ret, "order", number)
	if b.Changed != nil {
		b.Changed(ctx, id)
	}
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// TeamReturn is Mission Control's answer on a request (5b2): approve a waiting one, or refuse one that waits or is
// approved with no pickup booked, in words the shopper reads. A refusal lets the held sizes go and emails the shopper;
// either way the shopper's open order page follows at once.
func (b *Book) TeamReturn(ctx context.Context, orderID, number, action, actor, reason string) error {
	number, reason = strings.ToUpper(strings.TrimSpace(number)), strings.TrimSpace(reason)
	if !uuidRe.MatchString(orderID) || !returnNumberRe.MatchString(number) || !actorRe.MatchString(actor) {
		return ErrBadRequest
	}
	switch action {
	case "approve", "arrived":
		reason = ""
	case "refuse":
		if reason == "" || utf8.RuneCountInString(reason) > MaxRefuseReason {
			return ErrBadRequest
		}
	default:
		return ErrBadRequest
	}
	if err := b.Records.TeamReturn(ctx, orderID, number, action, actor, reason); err != nil {
		return err
	}
	slog.InfoContext(ctx, "The team answered a return or exchange", "return", number, "step", action)
	if action == "refuse" {
		b.notify(ctx, orderID, MailReturnRefused)
	} else if b.Changed != nil {
		b.Changed(ctx, orderID)
	}
	return nil
}

// ReturnPickup is a pickup Mission Control booked for an approved request (5b3): with Shiprocket, or by hand.
type ReturnPickup struct {
	Courier  string
	Tracking string
	On       *time.Time // the day the courier comes, nil when not known
}

var trackingRe = regexp.MustCompile(`^[A-Za-z0-9-]{4,40}$`)

// TeamReturnPickup is Mission Control's booked pickup (5b3): the request moves to pickup booked and the shopper is
// emailed the courier, the day and the tracking number. Sent again with the same tracking number it only takes a
// newer day, and emails nobody.
func (b *Book) TeamReturnPickup(ctx context.Context, orderID, number, actor string, p ReturnPickup) error {
	number, p.Courier, p.Tracking = strings.ToUpper(strings.TrimSpace(number)), strings.TrimSpace(p.Courier), strings.TrimSpace(p.Tracking)
	if !uuidRe.MatchString(orderID) || !returnNumberRe.MatchString(number) || !actorRe.MatchString(actor) ||
		p.Courier == "" || utf8.RuneCountInString(p.Courier) > 80 || !trackingRe.MatchString(p.Tracking) {
		return ErrBadRequest
	}
	first, err := b.Records.TeamReturnPickup(ctx, orderID, number, p)
	if err != nil {
		return err
	}
	slog.InfoContext(ctx, "A return pickup was booked", "return", number, "courier", p.Courier, "first", first)
	if first {
		b.notify(ctx, orderID, MailReturnPickup)
	} else if b.Changed != nil {
		b.Changed(ctx, orderID)
	}
	return nil
}

// AskReturn implements Records: inside the window, pieces not returned before, sizes of the same piece; the request,
// its pieces, photos and size holds in one transaction, so a size that is gone undoes it all.
func (s PGStore) AskReturn(ctx context.Context, orderID string, lines []returnLine, photos [][]byte) (string, error) {
	var number string
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		open, err := q.ReturnWindowOpen(ctx, uid(orderID))
		if err != nil {
			return fmt.Errorf("read return window: %w", err)
		}
		if !open {
			return ErrReturnClosed
		}
		bought, err := q.ReturnableLines(ctx, uid(orderID))
		if err != nil {
			return fmt.Errorf("read order lines: %w", err)
		}
		sizes, err := q.ExchangeSizes(ctx, uid(orderID))
		if err != nil {
			return fmt.Errorf("read sizes: %w", err)
		}
		byVariant := make(map[string]dbq.ReturnableLinesRow, len(bought))
		for _, l := range bought {
			byVariant[idOf(l.VariantID)] = l
		}
		exchange := false
		for _, l := range lines {
			b, ok := byVariant[l.VariantID]
			if !ok || b.InReturn || l.Quantity > b.Quantity {
				return ErrBadRequest
			}
			exchange = exchange || l.NewVariantID != ""
		}
		r, err := q.AskReturn(ctx, dbq.AskReturnParams{OrderID: uid(orderID), Exchange: exchange})
		if isUnique(err) {
			return ErrReturnOpen
		}
		if err != nil {
			return fmt.Errorf("ask return: %w", err)
		}
		number = r.Number
		for _, l := range lines {
			p := dbq.AddReturnLineParams{RequestID: r.ID, OrderLineID: byVariant[l.VariantID].ID, Quantity: l.Quantity, Reason: l.Reason}
			if l.NewVariantID != "" {
				size, free, ok := sizeOf(sizes, l.VariantID, l.NewVariantID)
				if !ok {
					return ErrBadRequest
				}
				if !free {
					return ErrSizeGone
				}
				p.NewVariantID, p.NewSize = uid(l.NewVariantID), size
			}
			if err := q.AddReturnLine(ctx, p); err != nil {
				return fmt.Errorf("add return line: %w", err)
			}
		}
		for i, b := range photos {
			if err := q.AddReturnPhoto(ctx, dbq.AddReturnPhotoParams{RequestID: r.ID, Position: int16(i + 1), Image: b}); err != nil {
				return fmt.Errorf("add return photo: %w", err)
			}
		}
		if !exchange {
			return nil
		}
		_, err = q.HoldReturnSizes(ctx, r.ID)
		switch dbCode(err) {
		case "OUT_OF_STOCK", "VARIANT_UNAVAILABLE":
			return ErrSizeGone
		case "RETURN_CLOSED":
			return ErrReturnClosed
		}
		if err != nil {
			return fmt.Errorf("hold sizes: %w", err)
		}
		return nil
	})
	return number, err
}

// sizeOf finds another size of an order's piece (the same piece and colour): its name, and whether it is free now.
func sizeOf(sizes []dbq.ExchangeSizesRow, lineVariant, newVariant string) (size string, free, ok bool) {
	for _, s := range sizes {
		if idOf(s.LineVariantID) == lineVariant && idOf(s.ID) == newVariant {
			return deref(s.Size), s.Available != nil && *s.Available > 0, true
		}
	}
	return "", false, false
}

// CallOffReturn implements Records: the request is closed and its held sizes let go, together.
func (s PGStore) CallOffReturn(ctx context.Context, orderID, number string) error {
	return s.inTx(ctx, func(q *dbq.Queries) error {
		id, err := q.CallOffReturn(ctx, dbq.CallOffReturnParams{OrderID: uid(orderID), Number: number})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrCannotCallOff
		}
		if err != nil {
			return fmt.Errorf("call off return: %w", err)
		}
		if _, err := q.ReleaseReturnSizes(ctx, id); err != nil {
			return fmt.Errorf("release sizes: %w", err)
		}
		return nil
	})
}

// TeamReturn implements Records: the answer, and on a refusal the held sizes let go, together.
func (s PGStore) TeamReturn(ctx context.Context, orderID, number, action, actor, reason string) error {
	return s.inTx(ctx, func(q *dbq.Queries) error {
		if action == "approve" || action == "arrived" {
			var err error
			if action == "approve" {
				_, err = q.ApproveReturn(ctx, dbq.ApproveReturnParams{Actor: actor, OrderID: uid(orderID), Number: number})
			} else {
				_, err = q.MarkReturnArrived(ctx, dbq.MarkReturnArrivedParams{OrderID: uid(orderID), Number: number})
			}
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrReturnMoved
			}
			if err != nil {
				return fmt.Errorf("%s return: %w", action, err)
			}
			return nil
		}
		id, err := q.RefuseReturn(ctx, dbq.RefuseReturnParams{Reason: reason, Actor: actor, OrderID: uid(orderID), Number: number})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrReturnMoved
		}
		if err != nil {
			return fmt.Errorf("refuse return: %w", err)
		}
		if _, err := q.ReleaseReturnSizes(ctx, id); err != nil {
			return fmt.Errorf("release sizes: %w", err)
		}
		return nil
	})
}

// TeamReturnPickup implements Records: answers whether this was the first time, when the shopper is emailed.
func (s PGStore) TeamReturnPickup(ctx context.Context, orderID, number string, p ReturnPickup) (bool, error) {
	var on pgtype.Date
	if p.On != nil {
		on = pgtype.Date{Time: *p.On, Valid: true}
	}
	row, err := s.q().BookReturnPickup(ctx, dbq.BookReturnPickupParams{Courier: p.Courier, Awb: p.Tracking, PickupOn: on, OrderID: uid(orderID), Number: number})
	if errors.Is(err, pgx.ErrNoRows) {
		return false, ErrPickupMoved
	}
	if err != nil {
		return false, fmt.Errorf("book return pickup: %w", err)
	}
	return row.First, nil
}

// returns fills the order page's requests, and while the window is open and nothing is in progress, which pieces can
// still be returned and the sizes each can change to.
func (s PGStore) returns(ctx context.Context, orderID pgtype.UUID, page *OrderPage, now time.Time) error {
	rows, err := s.q().OrderReturns(ctx, orderID)
	if err != nil {
		return fmt.Errorf("read returns: %w", err)
	}
	page.Returns = make([]ReturnRequest, 0, len(rows))
	open := false
	if len(rows) > 0 {
		lines, err := s.q().OrderReturnLines(ctx, orderID)
		if err != nil {
			return fmt.Errorf("read return lines: %w", err)
		}
		for _, r := range rows {
			req := ReturnRequest{Number: r.Number, State: r.State, RefuseReason: r.RefuseReason, AskedAt: r.AskedAt.Time,
				ClosedAt: timeOrNil(r.ClosedAt), Photos: int(r.Photos), Lines: []ReturnPiece{}, PickupCourier: r.PickupCourier,
				PickupTracking: deref(r.PickupAwb), SendBackReason: r.SendBackReason, ExchangeNumber: r.ExchangeNumber, Refund: r.Refund}
			if r.PickupOn.Valid {
				d := r.PickupOn.Time.Format(time.DateOnly)
				req.PickupOn = &d
			}
			for _, l := range lines {
				if l.RequestID == r.ID {
					req.Lines = append(req.Lines, ReturnPiece{Name: l.ProductName, Size: l.Size, Quantity: int(l.Quantity), Reason: l.Reason, NewSize: l.NewSize,
						Outcome: l.Outcome, RefundPaise: l.RefundPaise})
				}
			}
			open = open || !r.ClosedAt.Valid
			page.Returns = append(page.Returns, req)
		}
	}
	if page.Status != "delivered" || page.DeliveredAt == nil {
		return nil
	}
	until := returnUntil(*page.DeliveredAt)
	page.ReturnUntil, page.ReturnsClosed = &until, !now.Before(until)
	if open || page.ReturnsClosed {
		return nil
	}
	bought, err := s.q().ReturnableLines(ctx, orderID)
	if err != nil {
		return fmt.Errorf("read returnable lines: %w", err)
	}
	sizes, err := s.q().ExchangeSizes(ctx, orderID)
	if err != nil {
		return fmt.Errorf("read sizes: %w", err)
	}
	inReturn := make(map[string]bool, len(bought))
	for _, b := range bought {
		inReturn[idOf(b.VariantID)] = b.InReturn
	}
	for i := range page.Lines {
		l := &page.Lines[i]
		l.InReturn = inReturn[l.VariantID]
		page.CanReturn = page.CanReturn || !l.InReturn
		for _, sz := range sizes {
			if idOf(sz.LineVariantID) == l.VariantID {
				l.Sizes = append(l.Sizes, SizeChoice{VariantID: idOf(sz.ID), Size: deref(sz.Size), Available: sz.Available != nil && *sz.Available > 0})
			}
		}
	}
	return nil
}

// returnForMail is the number of the request a return email is about: the order's newest.
func (s PGStore) returnForMail(ctx context.Context, orderID string) (string, error) {
	n, err := s.q().ReturnForMail(ctx, uid(orderID))
	if err != nil {
		return "", fmt.Errorf("read return for email: %w", err)
	}
	return n, nil
}

// isUnique says the database refused a second row where only one may be: here a second request in progress.
func isUnique(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}
