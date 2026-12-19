// Package checkout turns a signed in shopper's bag into an order and takes payment for it (S9a). One page, three
// steps on the website; here, the order is made when Pay is pressed, Ready to ship pieces are held for 5 minutes,
// and the order becomes paid only on the server: Razorpay's signature or webhook, or the simulator's own answer.
// Pre-order pieces get their numbers in the same database step as paid; if the batch filled up meanwhile the
// payment is refunded in full and the shopper is told.
package checkout

import (
	"errors"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
)

// Refusals a checkout meets. The handler turns each into a plain answer.
var (
	ErrSignedOut  = errors.New("checkout: not signed in")
	ErrBadRequest = errors.New("checkout: bad request")
	ErrEmptyBag   = errors.New("checkout: nothing in the bag can be bought")
	ErrBagChanged = errors.New("checkout: the bag changed")
	ErrNoAddress  = errors.New("checkout: that address is not saved")
	ErrNotFound   = errors.New("checkout: not found")
	// ErrNameNeeded is an account without a name writing a review, which shows the name (onboarding O1).
	ErrNameNeeded     = errors.New("checkout: the account needs a name first")
	ErrUnavailable    = errors.New("checkout: payments are not available right now")
	ErrNotPaid        = errors.New("checkout: the payment did not go through")
	ErrWrongEngine    = errors.New("checkout: this order is not paid that way")
	ErrCannotRefund   = errors.New("checkout: this order cannot be refunded here")
	ErrRefundNotReady = errors.New("checkout: the refund could not be sent yet")
	// ErrStartOver means this checkout ran out of time or could not start: the page makes a fresh one.
	ErrStartOver = errors.New("checkout: start the checkout again")
	// ErrTooManyOpen is a shopper with several checkouts still holding pieces. Pay answers it as a TooManyOpen,
	// which says when the first hold ends.
	ErrTooManyOpen = errors.New("checkout: too many checkouts open")
	// errDuplicateKey is a second tap that raced the first to make the order.
	errDuplicateKey = errors.New("checkout: the order for this key was just made")
)

// DeliveryWindow is how many working days a Ready to ship piece takes to leave us, and how many the courier takes
// after that (19f3), set in Mission Control's delivery settings (S9c). Courier days of 0 read as DefaultCourier.
type DeliveryWindow struct{ Min, Max, CourierMin, CourierMax int }

// DefaultWindow is the window before Mission Control has saved one.
var DefaultWindow = DeliveryWindow{Min: 2, Max: 4, CourierMin: DefaultCourier.Min, CourierMax: DefaultCourier.Max}

// Promise is the window as the shopper reads it before paying, for example "Leaves us in 2 to 4 working days".
func (w DeliveryWindow) Promise() string {
	switch {
	case w.Min == w.Max && w.Max == 1:
		return "Leaves us in 1 working day"
	case w.Min == w.Max:
		return "Leaves us in " + itoa(w.Max) + " working days"
	}
	return "Leaves us in " + itoa(w.Min) + " to " + itoa(w.Max) + " working days"
}

var ist = time.FixedZone("IST", 5*3600+30*60)

// LeaveBy is the last day a Ready to ship piece bought at now may leave us: the window's last working day, counted
// in IST from the next day. Working days are Monday to Saturday.
// shortcut: public holidays are not skipped, add a holiday list in the delivery settings if a promise is missed.
func (w DeliveryWindow) LeaveBy(now time.Time) time.Time { return workdaysAfter(now, w.Max) }

// DefaultCourier is the courier's working days before Mission Control has saved them (owner, 3 Dec 2026, as given
// to Google Merchant Center: 2 to 4 days to leave plus 3 to 7 with the courier). A pin code's own courier days come
// with Shiprocket by API (5a).
var DefaultCourier = struct{ Min, Max int }{Min: 3, Max: 7}

// Arrival is when a Ready to ship piece bought at now reaches the shopper: the soonest it can leave plus the
// courier's quickest, to the last day it may leave plus the courier's slowest, counted like LeaveBy.
func (w DeliveryWindow) Arrival(now time.Time) (from, by time.Time) {
	cMin, cMax := w.Courier()
	return workdaysAfter(now, w.Min+cMin), workdaysAfter(now, w.Max+cMax)
}

// Courier is the courier's working days as saved, or DefaultCourier when none or odd ones were saved.
func (w DeliveryWindow) Courier() (lo, hi int) {
	if w.CourierMin < 1 || w.CourierMax < w.CourierMin {
		return DefaultCourier.Min, DefaultCourier.Max
	}
	return w.CourierMin, w.CourierMax
}

// workdaysAfter is the day n working days (Monday to Saturday) after now's day in IST.
func workdaysAfter(now time.Time, n int) time.Time {
	t := now.In(ist)
	d := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
	for i := 0; i < n; {
		d = d.AddDate(0, 0, 1)
		if d.Weekday() != time.Sunday {
			i++
		}
	}
	return d
}

// MaxOpenOrders is how many checkouts one shopper may have holding pieces at once.
const MaxOpenOrders = 3

// HoldFor is how long Ready to ship pieces are held while the shopper pays.
const HoldFor = 5 * time.Minute

// OpenHold is one of a shopper's unpaid checkouts still holding pieces, and when its hold ends.
type OpenHold struct {
	OrderID string
	Until   time.Time
}

// TooManyOpen is ErrTooManyOpen with the moment the shopper's first hold ends, so the page can say when to try again.
type TooManyOpen struct{ FreeAt time.Time }

func (TooManyOpen) Error() string { return ErrTooManyOpen.Error() }
func (TooManyOpen) Unwrap() error { return ErrTooManyOpen }

// BagLine is one bag line with today's catalog, as checkout reads it.
type BagLine struct {
	ID         string
	ProductID  string
	VariantID  string
	Quantity   int
	Slug       string
	Name       string
	SKU        string
	Size       string
	Colour     string
	SellState  string // preorder, ready, notify, gone, batch_closed
	PricePaise int64
	Available  int
	BatchID    string
	BatchNo    int
	DispatchBy *time.Time
	BatchLeft  int
	Image      *catalog.Image
}

// Line is a line checkout will buy.
type Line struct {
	ProductID  string `json:"-"`
	VariantID  string `json:"-"`
	Slug       string `json:"slug"`
	Name       string `json:"name"`
	SKU        string `json:"-"`
	Size       string `json:"size"`
	Colour     string `json:"colour"`
	Quantity   int    `json:"quantity"`
	PricePaise int64  `json:"price_paise"`
	TotalPaise int64  `json:"total_paise"`
	// DiscountPaise is what a redeem code takes off this line, whole rupees (Phase 7); the line costs TotalPaise less it.
	DiscountPaise int64 `json:"discount_paise"`
	// Preorder lines carry their batch; Ready to ship lines are held from stock.
	Preorder bool   `json:"preorder"`
	BatchID  string `json:"-"`
	BatchNo  int    `json:"batch_number,omitempty"`
	// DispatchBy is the batch's date for a Pre-order line and the window's last working day for a Ready to ship
	// one; the order line keeps it, so a later change to the window never moves a paid order.
	DispatchBy *time.Time `json:"-"`
	// Promise is the dispatch promise shown before paying.
	Promise string `json:"promise"`
	// Image is the product's first picture, shown beside the line; nil when it has none (the page shows the mark).
	Image *catalog.Image `json:"image"`
}

// Plan is what Pay will charge: the lines that can be bought today and those left out.
type Plan struct {
	Lines         []Line `json:"lines"`
	LeftOut       int    `json:"left_out"`
	SubtotalPaise int64  `json:"subtotal_paise"`
	// DiscountPaise is a redeem code's saving on the whole order (Phase 7); TotalPaise is the subtotal less it.
	DiscountPaise int64 `json:"discount_paise"`
	TotalPaise    int64 `json:"total_paise"`
	// Code is the code that applies; CodeTried is what the shopper gave, with CodeProblem saying why it gives nothing.
	Code        string      `json:"code,omitempty"`
	CodeTried   string      `json:"code_tried,omitempty"`
	CodeProblem string      `json:"code_problem,omitempty"`
	CodeRef     *codes.Code `json:"-"`
}

// promise is the dispatch promise of a Pre-order line, for example "Batch 01, leaves us by 12 Dec 2026".
func promise(batchNo int, by *time.Time) string {
	label := "Batch " + twoDigits(batchNo)
	if by == nil {
		return label + ", leaves us once the batch is made"
	}
	return label + ", leaves us by " + by.Format("2 Jan 2006")
}

func twoDigits(n int) string {
	if n < 10 && n >= 0 {
		return "0" + itoa(n)
	}
	return itoa(n)
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}

// PlanOf is the order the bag makes today. A line that can no longer be bought (gone, back to Notify me, its batch
// closed) is left out and counted. A line asking for more than is left (Ready to ship) or than the batch has free
// is refused as a whole with ErrBagChanged, so the shopper sees the bag again instead of a quietly smaller order.
func PlanOf(lines []BagLine, w DeliveryWindow, now time.Time) (Plan, error) {
	p := Plan{Lines: []Line{}}
	leaveBy := w.LeaveBy(now)
	for _, b := range lines {
		switch b.SellState {
		case "ready":
			if b.Available <= 0 {
				p.LeftOut++
				continue
			}
			if b.Quantity > b.Available {
				return Plan{}, ErrBagChanged
			}
		case "preorder":
			if b.BatchID == "" {
				p.LeftOut++
				continue
			}
			if b.Quantity > b.BatchLeft {
				return Plan{}, ErrBagChanged
			}
		default:
			p.LeftOut++
			continue
		}
		if b.PricePaise <= 0 || b.Quantity < 1 {
			p.LeftOut++
			continue
		}
		l := Line{
			ProductID: b.ProductID, VariantID: b.VariantID, Slug: b.Slug, Image: b.Image, Name: b.Name, SKU: b.SKU, Size: b.Size, Colour: b.Colour, Quantity: b.Quantity,
			PricePaise: b.PricePaise, TotalPaise: b.PricePaise * int64(b.Quantity), Promise: w.Promise(), DispatchBy: &leaveBy,
		}
		if b.SellState == "preorder" {
			l.Preorder, l.BatchID, l.BatchNo, l.DispatchBy = true, b.BatchID, b.BatchNo, b.DispatchBy
			l.Promise = promise(b.BatchNo, b.DispatchBy)
		}
		p.Lines = append(p.Lines, l)
		p.SubtotalPaise += l.TotalPaise
	}
	if len(p.Lines) == 0 {
		return Plan{}, ErrEmptyBag
	}
	// Delivery is free (owner decision, 18 Nov 2026), so the total is the subtotal.
	p.TotalPaise = p.SubtotalPaise
	return p, nil
}
