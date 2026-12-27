package checkout

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
)

// Shopper is the signed in person paying.
type Shopper struct {
	CustomerID string
	Email      string
	Name       string
}

// Address is a saved delivery address.
type Address struct {
	ID        string `json:"id"`
	FullName  string `json:"full_name"`
	Phone     string `json:"phone"`
	Line1     string `json:"line1"`
	Line2     string `json:"line2"`
	Landmark  string `json:"landmark"`
	City      string `json:"city"`
	StateCode string `json:"state_code"`
	Pincode   string `json:"pincode"`
	Note      string `json:"note"`
	GSTIN     string `json:"gstin"`
	IsDefault bool   `json:"is_default"`
}

// NewOrder is what Pay writes.
type NewOrder struct {
	Shopper    Shopper
	Address    Address
	Plan       Plan
	Engine     payments.Engine
	Key        string
	HoldUntil  time.Time
	SessionKey string
	// Gift and GiftNote are the gift choice (U7): no prices in the parcel, the note printed on a card.
	Gift     bool
	GiftNote string
}

// OrderRef names an order. HoldUntil is when its held Ready to ship pieces are let go.
type OrderRef struct {
	ID        string
	Number    string
	Status    string
	Total     int64
	HoldUntil time.Time
	// Engine and Mode are what the order was placed to be paid with. Only a payment of the same kind pays it.
	Engine string
	Mode   string
	// ShipTo is the order's address copy as one line (shipToKey), filled when found by its Pay key.
	ShipTo string
}

// shipToKey is an address and the gift choice as one line, the same way OrderByIdempotencyKey reads an order's copy.
func shipToKey(a Address, gift bool, note string) string {
	return strings.Join([]string{a.FullName, a.Phone, a.Line1, a.Line2, a.Landmark, a.City, a.StateCode, a.Pincode, a.Note, a.GSTIN,
		strconv.FormatBool(gift), note}, "|")
}

const (
	// maxGiftNote and maxGiftLines bound a gift note: what fits on the card.
	maxGiftNote  = 200
	maxGiftLines = 4
)

// ErrGiftNote means the gift note is longer than the card holds.
var ErrGiftNote = errors.New("checkout: gift note too long")

// giftNote is the note as kept: plain text tidied like a review's words, none when the order is not a gift.
func giftNote(gift bool, note string) (string, error) {
	if !gift {
		return "", nil
	}
	note = cleanWords(note)
	if utf8.RuneCountInString(note) > maxGiftNote || strings.Count(note, "\n") >= maxGiftLines {
		return "", ErrGiftNote
	}
	return note, nil
}

// OpenPayment is a payment still waiting for the shopper.
type OpenPayment struct {
	ID              string
	ProviderOrderID string
	Engine          string
	Mode            string
	Amount          int64
}

// Capture is a payment the engine says was taken.
type Capture struct {
	ProviderOrderID   string
	ProviderPaymentID string
	Method            string
	AmountPaise       int64
	// Currency is what the engine says was paid in; anything but INR is refunded, never paid.
	Currency string
}

// Outcome of the paid step.
const (
	OutcomePaid        = "paid"         // the order is paid now
	OutcomeAlready     = "already"      // a repeat: it was paid before
	OutcomeNeedsRefund = "needs_refund" // money was taken for an order that cannot be filled: refund it
)

// PaidResult is what the paid step did.
type PaidResult struct {
	Outcome   string
	OrderID   string
	Number    string
	PaymentID string
	Engine    string
	Mode      string
	Amount    int64
	// Why says, for a refund, why the order could not be filled.
	Why string
}

// RefundRow is a refund in the records.
type RefundRow struct {
	ID       string
	Status   string
	Provider string
	Created  bool
	// First is a created refund that is the order's first: a refund sent again after one failed is not, so the
	// shopper is emailed once.
	First bool
}

// Paid is a captured payment of an order, for a refund.
type Paid struct {
	PaymentID         string
	Engine            string
	Mode              string
	ProviderPaymentID string
	Amount            int64
}

// Store is what checkout needs from the database. Every method is one transaction.
type Store interface {
	Shopper(ctx context.Context, tokenHash []byte) (Shopper, error)
	Addresses(ctx context.Context, tokenHash []byte) ([]Address, error)
	MarkAddressUsed(ctx context.Context, tokenHash []byte, id string) error
	BagLines(ctx context.Context, customerID string) ([]BagLine, error)
	// DeliveryWindow is the working days a Ready to ship piece takes to leave us.
	DeliveryWindow(ctx context.Context) (DeliveryWindow, error)
	// FindCode is the active redeem code with this text and what it covers; false when there is none (Phase 7).
	FindCode(ctx context.Context, text string) (codes.Code, bool, error)
	// CodeAllowed says whether this shopper may use the code now (used up, used already, a first order only); a
	// refusal is CodeRefused. Read without the lock: Pay checks again under it.
	CodeAllowed(ctx context.Context, c codes.Code, customerID string) error
	OrderByKey(ctx context.Context, customerID, key string) (OrderRef, bool, error)
	// CreateOrder writes the order, its lines and holds Ready to ship stock. Not enough stock is ErrBagChanged.
	CreateOrder(ctx context.Context, o NewOrder) (OrderRef, error)
	// CancelUnpaid lets an order go only while it is still waiting and no money was taken, checked under the
	// order's lock; it answers false and changes nothing otherwise.
	CancelUnpaid(ctx context.Context, orderID, note string) (bool, error)
	// CancelPaid cancels a paid order that is not packed yet, for a refund. Already cancelled is fine; any other
	// state is ErrCannotRefund.
	CancelPaid(ctx context.Context, orderID, note string) error
	// OpenCancelRequest records the shopper's request to cancel a paid order, under the order's lock so it never
	// races a packing. A packed or later order is ErrCannotCancel; a request already open answers false.
	OpenCancelRequest(ctx context.Context, orderID, reason string) (bool, error)
	// CloseCancelRequest settles the order's open request as accepted or kept; false when none is open.
	CloseCancelRequest(ctx context.Context, orderID, state, actor, note string) (bool, error)
	// CancelRequested cancels a paid order for its open request and closes the request as accepted, together under
	// the order's lock. No open request any more (kept a moment ago) or not paid answers false and changes nothing.
	CancelRequested(ctx context.Context, orderID, note string) (bool, error)
	// DueCancelRequests lists the open requests asked before the cut off, or whose order has moved on.
	DueCancelRequests(ctx context.Context, before time.Time) ([]DueCancel, error)
	// OpenOrders lists the shopper's checkouts still holding pieces, the first to run out first.
	OpenOrders(ctx context.Context, customerID string) ([]OpenHold, error)
	AddPayment(ctx context.Context, orderID string, engine payments.Engine, providerOrderID string, amount int64) error
	OpenPayment(ctx context.Context, orderID string) (OpenPayment, bool, error)
	PaymentOwner(ctx context.Context, providerOrderID string) (customerID, engine string, err error)
	MarkPaid(ctx context.Context, c Capture) (PaidResult, error)
	MarkFailed(ctx context.Context, providerOrderID, providerPaymentID, reason string) error
	CapturedPayment(ctx context.Context, orderID string) (Paid, bool, error)
	OrderForRefund(ctx context.Context, orderID string) (OrderRef, error)
	StartRefund(ctx context.Context, orderID, paymentID string, amount int64, reason, actor string) (RefundRow, error)
	SetRefund(ctx context.Context, refundID, status, providerRefundID string) error
	SetRefundByProvider(ctx context.Context, providerRefundID, providerPaymentID, status string) ([]string, error)
	StuckRefunds(ctx context.Context, before time.Time) ([]Stuck, error)
	// ClaimRefund lets one sender at a time send a stuck refund again.
	ClaimRefund(ctx context.Context, refundID string, before time.Time) (bool, error)
	// Payable says whether a payment of this amount may be taken: its order still waits and the amount is the
	// order's. ErrNotFound when the payment is not one of ours.
	Payable(ctx context.Context, providerOrderID string, amount int64) (bool, error)
	EventSeen(ctx context.Context, engine, eventID string) (bool, error)
	RecordEvent(ctx context.Context, engine, eventID, kind string) error
	StaleOrders(ctx context.Context, before time.Time) ([]string, error)
	// AddEvent writes a checkout step (steps.go) on a visit the store counted; an unknown visit is skipped.
	AddEvent(ctx context.Context, visit, name string, details map[string]string, at time.Time) error
}

// Stuck is a refund written but never sent.
type Stuck struct {
	ID      string
	OrderID string
	Reason  string
	Actor   string
	Paid    Paid
}

// Service is checkout. Secrets is nil when STORE_SECRETS_KEY is not set: then only the simulator works.
type Service struct {
	Store   Store
	Secrets payments.Secrets
	// AllowSimulator lets the store's own test window take orders. Off in production, where a shopper could
	// otherwise mark an order paid without paying: there, no Razorpay means no checkout.
	AllowSimulator bool
	// HashToken turns a session token into the hash the database keeps.
	HashToken func(string) []byte
	Now       func() time.Time
	// Pick chooses the engine; tests replace it.
	Pick func(ctx context.Context, s payments.Secrets) (payments.Engine, error)
	// RazorpayBase points Razorpay calls at a fake in tests; empty is Razorpay itself.
	RazorpayBase string
	// Notify sends an order email (MailPaid, MailUnfilled, MailCancelled) in the background; nil sends none.
	Notify func(ctx context.Context, orderID, kind string)
	// NotifyQuestion sends a question email (questions.go) in the background; nil sends none.
	NotifyQuestion func(ctx context.Context, ticketID, kind string)
	// Changed hears of an order that changed with no email to send (a refund Razorpay finished); nil hears nothing.
	Changed func(ctx context.Context, orderID string)
}

func (s *Service) notify(ctx context.Context, orderID, kind string) {
	if s.Notify != nil {
		s.Notify(ctx, orderID, kind)
	}
}

// keys is Razorpay with the saved keys, nil when none are saved.
func (s *Service) keys(ctx context.Context) (*payments.Razorpay, error) {
	rz, err := payments.Keys(ctx, s.Secrets)
	if rz != nil && s.RazorpayBase != "" {
		rz.Base = s.RazorpayBase
	}
	return rz, err
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Service) pick(ctx context.Context) (payments.Engine, error) {
	pick := payments.Pick
	if s.Pick != nil {
		pick = s.Pick
	}
	e, err := pick(ctx, s.Secrets)
	if err != nil {
		return payments.Engine{}, err
	}
	if e.Name == payments.EngineSimulator && !s.AllowSimulator {
		return payments.Engine{}, errNoEngine
	}
	return e, nil
}

// errNoEngine is no Razorpay set up where the simulator is not allowed.
var errNoEngine = errors.New("checkout: no payment engine is set up")

var (
	keyRe   = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
	uuidRe  = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	provRe  = regexp.MustCompile(`^[A-Za-z0-9_]{1,64}$`)
	signRe  = regexp.MustCompile(`^[0-9a-fA-F]{64}$`)
	actorRe = regexp.MustCompile(`^mc:[0-9a-f-]{36}$`)
)

func randomID(prefix string) (string, error) {
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("random id: %w", err)
	}
	return prefix + strings.ReplaceAll(base64.RawURLEncoding.EncodeToString(b), "-", "x"), nil
}

func (s *Service) shopper(ctx context.Context, token string) (Shopper, []byte, error) {
	if token == "" || s.HashToken == nil {
		return Shopper{}, nil, ErrSignedOut
	}
	hash := s.HashToken(token)
	sh, err := s.Store.Shopper(ctx, hash)
	return sh, hash, err
}

// Summary is what the checkout page shows before Pay.
type Summary struct {
	Plan      Plan      `json:"plan"`
	Addresses []Address `json:"addresses"`
	Email     string    `json:"email"`
	// Name is the account's name, so the first address starts with it (U1).
	Name   string  `json:"name"`
	States []State `json:"states"`
	// Test says the payment will not be real money, so the page shows a Test payment mark.
	Test bool `json:"test"`
}

// Start reads the bag as checkout will charge it and the saved addresses, and writes checkout_open on the visit.
// planFor is the order the bag makes today with the shopper's code taken off (a code that gives nothing here leaves
// the plan whole and says why).
func (s *Service) planFor(ctx context.Context, lines []BagLine, w DeliveryWindow, typed string) (Plan, error) {
	plan, err := PlanOf(lines, w, s.now())
	if err != nil {
		return Plan{}, err
	}
	if typed == "" {
		return plan, nil
	}
	text := codes.Clean(typed)
	c, found, err := s.Store.FindCode(ctx, text)
	if errors.Is(err, codes.ErrTooManyTries) {
		plan.CodeTried, plan.CodeProblem = clip(typed), codes.WordsTooMany
		return plan, nil
	}
	if err != nil {
		return Plan{}, err
	}
	if text == "" {
		ApplyCode(&plan, clip(typed), codes.Code{}, false, s.now())
		return plan, nil
	}
	ApplyCode(&plan, text, c, found, s.now())
	return plan, nil
}

// clip never echoes back more than a code could be.
func clip(typed string) string {
	if r := []rune(typed); len(r) > 24 {
		return string(r[:24])
	}
	return typed
}

// Start is the checkout page: the plan with the shopper's code, their addresses and the payments switch.
func (s *Service) Start(ctx context.Context, token, visit, code string) (Summary, error) {
	sh, hash, err := s.shopper(ctx, token)
	if err != nil {
		return Summary{}, err
	}
	lines, err := s.Store.BagLines(ctx, sh.CustomerID)
	if err != nil {
		return Summary{}, err
	}
	w, err := s.Store.DeliveryWindow(ctx)
	if err != nil {
		return Summary{}, err
	}
	plan, err := s.planFor(ctx, lines, w, code)
	if err != nil {
		return Summary{}, err
	}
	if plan.CodeRef != nil {
		// The bag cannot know who is shopping; checkout can, so a code this shopper may not use is said here, not at Pay.
		if err := s.Store.CodeAllowed(ctx, *plan.CodeRef, sh.CustomerID); err != nil {
			words, refused := IsCodeRefused(err)
			if !refused {
				return Summary{}, err
			}
			DropCode(&plan, words)
		}
	}
	addrs, err := s.Store.Addresses(ctx, hash)
	if err != nil {
		return Summary{}, err
	}
	e, err := s.pick(ctx)
	if err != nil {
		return Summary{}, ErrUnavailable
	}
	s.step(ctx, visit, StepCheckoutOpen, "", "")
	return Summary{Plan: plan, Addresses: addrs, Email: sh.Email, Name: sh.Name, States: States(), Test: !e.Live()}, nil
}

// PayRequest is a tap of Pay.
type PayRequest struct {
	AddressID string `json:"address_id" validate:"required"`
	// Key is made by the page once per checkout, so a double tap or a retried request makes one order.
	Key string `json:"key" validate:"required"`
	// Total is the total the page showed. A different total today is ErrBagChanged.
	Total int64 `json:"total_paise" validate:"required,gt=0"`
	// Visit is the shopper's visit, added by the website's server from its cookie, for the pay_start step.
	Visit string `json:"visit"`
	// Code is the shopper's redeem code, from the website's server (CodeHeader), never the body.
	Code string `json:"-"`
	// Gift marks the order as a gift (U7); GiftNote is printed on its card, up to 200 letters on 4 lines.
	Gift     bool   `json:"gift"`
	GiftNote string `json:"gift_note" validate:"max=1000"`
}

// Window is what the page needs to open the payment window.
type Window struct {
	OrderNumber     string `json:"order_number"`
	Engine          string `json:"engine"`
	Test            bool   `json:"test"`
	ProviderOrderID string `json:"provider_order_id"`
	AmountPaise     int64  `json:"amount_paise"`
	// KeyID is Razorpay's public key ID for its window; empty for the simulator.
	KeyID string `json:"key_id,omitempty"`
	// Prefill is shown in Razorpay's window.
	Name  string `json:"name"`
	Email string `json:"email"`
	Phone string `json:"phone"`
	// Paid says this tap found the order already paid.
	Paid bool `json:"paid"`
}

// Pay makes the order (or finds the one a first tap made) and opens a payment for it.
func (s *Service) Pay(ctx context.Context, token string, req PayRequest) (Window, error) {
	if !keyRe.MatchString(req.Key) || !uuidRe.MatchString(req.AddressID) || req.Total <= 0 {
		return Window{}, ErrBadRequest
	}
	note, err := giftNote(req.Gift, req.GiftNote)
	if err != nil {
		return Window{}, err
	}
	sh, hash, err := s.shopper(ctx, token)
	if err != nil {
		return Window{}, err
	}
	addrs, err := s.Store.Addresses(ctx, hash)
	if err != nil {
		return Window{}, err
	}
	var addr *Address
	for i := range addrs {
		if addrs[i].ID == req.AddressID {
			addr = &addrs[i]
		}
	}
	if addr == nil {
		return Window{}, ErrNoAddress
	}
	w := Window{Name: addr.FullName, Email: sh.Email, Phone: addr.Phone}

	if prior, ok, err := s.Store.OrderByKey(ctx, sh.CustomerID, req.Key); err != nil {
		return Window{}, err
	} else if ok {
		if prior.Status == "pending_payment" && (prior.Total != req.Total || prior.ShipTo != shipToKey(*addr, req.Gift, note)) {
			// The same Pay key for another address, gift choice or total: never pay the first order for the new choice.
			if _, err := s.Store.CancelUnpaid(ctx, prior.ID, "The shopper changed the address, the gift or the bag"); err != nil {
				slog.WarnContext(ctx, "Could not let a changed checkout go", "order", prior.Number, "error", err)
			}
			return Window{}, ErrStartOver
		}
		return s.again(ctx, prior, w)
	}

	engine, err := s.pick(ctx)
	if err != nil {
		if !errors.Is(err, errNoEngine) {
			slog.ErrorContext(ctx, "Checkout could not read the payments switch, Pay is refused until it can", "error", err)
		}
		return Window{}, ErrUnavailable
	}
	lines, err := s.Store.BagLines(ctx, sh.CustomerID)
	if err != nil {
		return Window{}, err
	}
	dw, err := s.Store.DeliveryWindow(ctx)
	if err != nil {
		return Window{}, err
	}
	plan, err := s.planFor(ctx, lines, dw, req.Code)
	if err != nil {
		return Window{}, err
	}
	if plan.TotalPaise != req.Total {
		return Window{}, ErrBagChanged
	}
	// Only now, with a Pay that will go ahead, is an older checkout let go for it.
	if err := s.makeRoom(ctx, sh.CustomerID); err != nil {
		return Window{}, err
	}
	order, err := s.Store.CreateOrder(ctx, NewOrder{
		Shopper: sh, Address: *addr, Plan: plan, Engine: engine, Key: req.Key,
		// Holds are counted per shopper, so one account can never hold more than 20 sizes at once.
		HoldUntil: s.now().Add(HoldFor), SessionKey: "shopper:" + sh.CustomerID,
		Gift: req.Gift, GiftNote: note,
	})
	if errors.Is(err, errDuplicateKey) {
		// The other tap made the order a moment ago: answer with it.
		prior, ok, ferr := s.Store.OrderByKey(ctx, sh.CustomerID, req.Key)
		if ferr != nil || !ok {
			return Window{}, ErrStartOver
		}
		return s.again(ctx, prior, w)
	}
	if err != nil {
		return Window{}, err
	}
	if err := s.Store.MarkAddressUsed(ctx, hash, addr.ID); err != nil {
		slog.WarnContext(ctx, "Could not mark the delivery address as used", "order", order.Number, "error", err)
	}
	provider, err := s.openWith(ctx, engine, order)
	if err != nil {
		if _, cerr := s.Store.CancelUnpaid(ctx, order.ID, "The payment could not be started"); cerr != nil {
			slog.ErrorContext(ctx, "Could not cancel an order whose payment would not start", "order", order.Number, "error", cerr)
		}
		return Window{}, ErrUnavailable
	}
	s.step(ctx, req.Visit, StepPayStart, order.Number, plan.Code)
	// The note is never logged: it is personal.
	slog.InfoContext(ctx, "Order placed, waiting for payment", "order", order.Number, "amount_paise", order.Total, "engine", engine.Name, "mode", engine.Mode, "gift", req.Gift)
	w.OrderNumber, w.Engine, w.Test, w.ProviderOrderID, w.AmountPaise = order.Number, engine.Name, !engine.Live(), provider, order.Total
	if engine.Razorpay != nil {
		w.KeyID = engine.Razorpay.KeyID
	}
	return w, nil
}

// openWith asks the engine for a payment of the order's exact total and records it.
func (s *Service) openWith(ctx context.Context, engine payments.Engine, order OrderRef) (string, error) {
	var provider string
	var err error
	if engine.Name == payments.EngineRazorpay {
		provider, err = engine.Razorpay.CreateOrder(ctx, order.Number, order.Total, order.ID)
		if err != nil {
			slog.ErrorContext(ctx, "Razorpay would not start a payment", "order", order.Number, "error", err)
			return "", err
		}
	} else if provider, err = randomID("sim_order_"); err != nil {
		return "", err
	}
	if err := s.Store.AddPayment(ctx, order.ID, engine, provider, order.Total); err != nil {
		return "", err
	}
	return provider, nil
}

// again answers a second tap: the paid order, the payment still open, or a fresh payment after a failed one.
func (s *Service) again(ctx context.Context, prior OrderRef, w Window) (Window, error) {
	w.OrderNumber, w.AmountPaise = prior.Number, prior.Total
	switch prior.Status {
	case "pending_payment":
	case "cancelled":
		return Window{}, ErrStartOver
	default:
		w.Paid = true
		return w, nil
	}
	if !prior.HoldUntil.IsZero() && s.now().After(prior.HoldUntil) {
		// The pieces held for this checkout were let go: paying now could buy a piece already sold.
		if _, err := s.Store.CancelUnpaid(ctx, prior.ID, "The checkout ran out of time"); err != nil {
			slog.WarnContext(ctx, "Could not let a timed out checkout go", "order", prior.Number, "error", err)
		}
		return Window{}, ErrStartOver
	}
	engine, err := s.pick(ctx)
	if err != nil {
		return Window{}, ErrUnavailable
	}
	if prior.Engine != engine.Name || prior.Mode != engine.Mode {
		// The payments switch moved since this order was placed. A real order is never paid with test money (and
		// a test order never takes real money): this checkout ends and a fresh one is made the new way.
		if _, err := s.Store.CancelUnpaid(ctx, prior.ID, "The way of paying changed during checkout"); err != nil {
			slog.WarnContext(ctx, "Could not let a checkout go after the payments switch moved", "order", prior.Number, "error", err)
		}
		return Window{}, ErrStartOver
	}
	open, ok, err := s.Store.OpenPayment(ctx, prior.ID)
	if err != nil {
		return Window{}, err
	}
	if ok && open.Engine == engine.Name && open.Mode == engine.Mode {
		w.Engine, w.Test, w.ProviderOrderID = open.Engine, !engine.Live(), open.ProviderOrderID
		if engine.Razorpay != nil {
			w.KeyID = engine.Razorpay.KeyID
		}
		return w, nil
	}
	provider, err := s.openWith(ctx, engine, prior)
	if err != nil {
		return Window{}, ErrUnavailable
	}
	w.Engine, w.Test, w.ProviderOrderID = engine.Name, !engine.Live(), provider
	if engine.Razorpay != nil {
		w.KeyID = engine.Razorpay.KeyID
	}
	return w, nil
}

// makeRoom keeps a shopper under MaxOpenOrders before a new checkout: a new Pay means the older unpaid ones were
// left, so the oldest are let go and their pieces go back. Money that still arrives for one is refunded by the
// usual paid step. The open checkouts are read again after every try, so two Pay taps at once never let go more
// than needed (the second finds the room the first made), and one that cannot be let go (money is arriving for
// it, or the cancel failed) is passed over for the next. Only when none can go is the shopper asked to wait, until
// the first hold ends.
func (s *Service) makeRoom(ctx context.Context, customerID string) error {
	tried := map[string]bool{}
	for {
		holds, err := s.Store.OpenOrders(ctx, customerID)
		if err != nil || len(holds) < MaxOpenOrders {
			return err
		}
		next := ""
		for _, h := range holds {
			if !tried[h.OrderID] {
				next = h.OrderID
				break
			}
		}
		if next == "" {
			return TooManyOpen{FreeAt: holds[0].Until}
		}
		tried[next] = true
		done, err := s.Store.CancelUnpaid(ctx, next, "The shopper started a new checkout")
		switch {
		case err != nil:
			slog.WarnContext(ctx, "Could not let an older checkout go for a new one", "order_id", next, "error", err)
		case done:
			slog.InfoContext(ctx, "Older unpaid checkout let go for a new one", "order_id", next)
		}
	}
}
