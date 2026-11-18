package checkout

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
)

// Shopper is the signed in person paying.
type Shopper struct {
	CustomerID string
	Email      string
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
	OrderByKey(ctx context.Context, customerID, key string) (OrderRef, bool, error)
	// CreateOrder writes the order, its lines and holds Ready to ship stock. Not enough stock is ErrBagChanged.
	CreateOrder(ctx context.Context, o NewOrder) (OrderRef, error)
	// CancelUnpaid lets an order go only while it is still waiting and no money was taken, checked under the
	// order's lock; it answers false and changes nothing otherwise.
	CancelUnpaid(ctx context.Context, orderID, note string) (bool, error)
	// CancelPaid cancels a paid order that is not packed yet, for a refund. Already cancelled is fine; any other
	// state is ErrCannotRefund.
	CancelPaid(ctx context.Context, orderID, note string) error
	// OpenOrders counts the shopper's checkouts still holding pieces.
	OpenOrders(ctx context.Context, customerID string) (int, error)
	AddPayment(ctx context.Context, orderID string, engine payments.Engine, providerOrderID string, amount int64) error
	OpenPayment(ctx context.Context, orderID string) (OpenPayment, bool, error)
	PaymentOwner(ctx context.Context, providerOrderID string) (customerID, engine string, err error)
	MarkPaid(ctx context.Context, c Capture) (PaidResult, error)
	MarkFailed(ctx context.Context, providerOrderID, providerPaymentID, reason string) error
	CapturedPayment(ctx context.Context, orderID string) (Paid, bool, error)
	OrderForRefund(ctx context.Context, orderID string) (OrderRef, error)
	StartRefund(ctx context.Context, orderID, paymentID string, amount int64, reason, actor string) (RefundRow, error)
	SetRefund(ctx context.Context, refundID, status, providerRefundID string) error
	SetRefundByProvider(ctx context.Context, providerRefundID, providerPaymentID, status string) error
	StuckRefunds(ctx context.Context, before time.Time) ([]Stuck, error)
	EventSeen(ctx context.Context, engine, eventID string) (bool, error)
	RecordEvent(ctx context.Context, engine, eventID, kind string) error
	StaleOrders(ctx context.Context, before time.Time) ([]string, error)
}

// Stuck is a refund written but never sent.
type Stuck struct {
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
	eventRe = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,100}$`)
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
	// Test says the payment will not be real money, so the page shows a Test payment mark.
	Test bool `json:"test"`
}

// Start reads the bag as checkout will charge it and the saved addresses.
func (s *Service) Start(ctx context.Context, token string) (Summary, error) {
	sh, hash, err := s.shopper(ctx, token)
	if err != nil {
		return Summary{}, err
	}
	lines, err := s.Store.BagLines(ctx, sh.CustomerID)
	if err != nil {
		return Summary{}, err
	}
	plan, err := PlanOf(lines)
	if err != nil {
		return Summary{}, err
	}
	addrs, err := s.Store.Addresses(ctx, hash)
	if err != nil {
		return Summary{}, err
	}
	e, err := s.pick(ctx)
	if err != nil {
		return Summary{}, ErrUnavailable
	}
	return Summary{Plan: plan, Addresses: addrs, Email: sh.Email, Test: !e.Live()}, nil
}

// PayRequest is a tap of Pay.
type PayRequest struct {
	AddressID string `json:"address_id" validate:"required"`
	// Key is made by the page once per checkout, so a double tap or a retried request makes one order.
	Key string `json:"key" validate:"required"`
	// Total is the total the page showed. A different total today is ErrBagChanged.
	Total int64 `json:"total_paise" validate:"required,gt=0"`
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
		return s.again(ctx, prior, w)
	}

	engine, err := s.pick(ctx)
	if err != nil {
		if !errors.Is(err, errNoEngine) {
			slog.ErrorContext(ctx, "Checkout could not read the payments switch, Pay is refused until it can", "error", err)
		}
		return Window{}, ErrUnavailable
	}
	if open, err := s.Store.OpenOrders(ctx, sh.CustomerID); err != nil {
		return Window{}, err
	} else if open >= MaxOpenOrders {
		return Window{}, ErrTooManyOpen
	}
	lines, err := s.Store.BagLines(ctx, sh.CustomerID)
	if err != nil {
		return Window{}, err
	}
	plan, err := PlanOf(lines)
	if err != nil {
		return Window{}, err
	}
	if plan.TotalPaise != req.Total {
		return Window{}, ErrBagChanged
	}
	order, err := s.Store.CreateOrder(ctx, NewOrder{
		Shopper: sh, Address: *addr, Plan: plan, Engine: engine, Key: req.Key,
		// Holds are counted per shopper, so one account can never hold more than 20 sizes at once.
		HoldUntil: s.now().Add(HoldFor), SessionKey: "shopper:" + sh.CustomerID,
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
	slog.InfoContext(ctx, "Order placed, waiting for payment", "order", order.Number, "amount_paise", order.Total, "engine", engine.Name, "mode", engine.Mode)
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

// Done is what the page shows after a payment.
type Done struct {
	OrderNumber string `json:"order_number"`
	Paid        bool   `json:"paid"`
	// Refunded says the money was taken but the pieces were gone, so it is being refunded.
	Refunded bool `json:"refunded"`
}

// ConfirmRequest is what Razorpay's window hands back.
type ConfirmRequest struct {
	ProviderOrderID string `json:"razorpay_order_id" validate:"required"`
	PaymentID       string `json:"razorpay_payment_id" validate:"required"`
	Signature       string `json:"razorpay_signature" validate:"required"`
}

// Confirm checks Razorpay's signature, reads the payment back from Razorpay (the browser's word is never enough),
// takes an authorised payment and runs the paid step.
func (s *Service) Confirm(ctx context.Context, token string, req ConfirmRequest) (Done, error) {
	if !provRe.MatchString(req.ProviderOrderID) || !provRe.MatchString(req.PaymentID) || !signRe.MatchString(req.Signature) {
		return Done{}, ErrBadRequest
	}
	sh, _, err := s.shopper(ctx, token)
	if err != nil {
		return Done{}, err
	}
	owner, engine, err := s.Store.PaymentOwner(ctx, req.ProviderOrderID)
	if err != nil {
		return Done{}, err
	}
	if owner != sh.CustomerID {
		return Done{}, ErrNotFound
	}
	if engine != payments.EngineRazorpay {
		return Done{}, ErrWrongEngine
	}
	rz, err := s.keys(ctx)
	if err != nil || rz == nil {
		return Done{}, ErrUnavailable
	}
	if !rz.VerifyReturn(req.ProviderOrderID, req.PaymentID, req.Signature) {
		slog.WarnContext(ctx, "A payment return came back with a wrong signature, not marked paid", "provider_order", req.ProviderOrderID)
		return Done{}, ErrNotPaid
	}
	p, err := rz.FetchPayment(ctx, req.PaymentID)
	if err != nil {
		return Done{}, ErrUnavailable
	}
	if p.OrderID != req.ProviderOrderID {
		slog.WarnContext(ctx, "A payment return named a payment of another order, not marked paid", "provider_order", req.ProviderOrderID)
		return Done{}, ErrNotPaid
	}
	return s.settle(ctx, rz, p)
}

// settle runs the paid step for a Razorpay payment it has read back, capturing it first when only authorised.
func (s *Service) settle(ctx context.Context, rz *payments.Razorpay, p payments.Payment) (Done, error) {
	if p.Status == "authorized" {
		captured, err := rz.Capture(ctx, p.ID, p.AmountPaise)
		if err != nil {
			// Taken already (the account captures by itself, or the webhook got there first): read it again.
			again, ferr := rz.FetchPayment(ctx, p.ID)
			if ferr != nil || again.Status != "captured" {
				slog.ErrorContext(ctx, "Razorpay would not take an authorised payment", "payment", p.ID, "error", err)
				return Done{}, ErrUnavailable
			}
			captured = again
		}
		p = captured
	}
	if p.Status == "failed" {
		if err := s.Store.MarkFailed(ctx, p.OrderID, p.ID, p.Reason); err != nil {
			return Done{}, err
		}
		return Done{}, ErrNotPaid
	}
	if p.Status != "captured" {
		return Done{}, ErrNotPaid
	}
	return s.paid(ctx, Capture{ProviderOrderID: p.OrderID, ProviderPaymentID: p.ID, Method: p.Method, AmountPaise: p.AmountPaise, Currency: p.Currency})
}

// paid runs the paid step and refunds at once when the order could not be filled.
func (s *Service) paid(ctx context.Context, c Capture) (Done, error) {
	r, err := s.Store.MarkPaid(ctx, c)
	if err != nil {
		return Done{}, err
	}
	switch r.Outcome {
	case OutcomePaid:
		slog.InfoContext(ctx, "Order paid", "order", r.Number, "amount_paise", r.Amount, "method", c.Method, "engine", r.Engine, "mode", r.Mode)
		return Done{OrderNumber: r.Number, Paid: true}, nil
	case OutcomeAlready:
		return Done{OrderNumber: r.Number, Paid: true}, nil
	}
	slog.WarnContext(ctx, "Money taken for an order that cannot be filled, refunding it in full", "order", r.Number, "why", r.Why)
	if _, err := s.refund(ctx, r.OrderID, Paid{PaymentID: r.PaymentID, Engine: r.Engine, Mode: r.Mode, ProviderPaymentID: c.ProviderPaymentID, Amount: r.Amount}, r.Why, "store"); err != nil {
		// The refund row stays pending and is sent again; the shopper is told it is on its way.
		slog.ErrorContext(ctx, "The automatic refund could not be sent yet", "order", r.Number, "error", err)
	}
	return Done{OrderNumber: r.Number, Refunded: true}, nil
}

// SimulateRequest is the tester's choice in the simulator's window.
type SimulateRequest struct {
	ProviderOrderID string `json:"provider_order_id" validate:"required"`
	Outcome         string `json:"outcome" validate:"required,oneof=paid failed"`
}

// Simulate is the store's own test window: no money moves, and only an order opened on the simulator answers.
func (s *Service) Simulate(ctx context.Context, token string, req SimulateRequest) (Done, error) {
	if !provRe.MatchString(req.ProviderOrderID) || (req.Outcome != "paid" && req.Outcome != "failed") {
		return Done{}, ErrBadRequest
	}
	sh, _, err := s.shopper(ctx, token)
	if err != nil {
		return Done{}, err
	}
	owner, engine, err := s.Store.PaymentOwner(ctx, req.ProviderOrderID)
	if err != nil {
		return Done{}, err
	}
	if owner != sh.CustomerID {
		return Done{}, ErrNotFound
	}
	if engine != payments.EngineSimulator {
		return Done{}, ErrWrongEngine
	}
	if !s.AllowSimulator {
		return Done{}, ErrUnavailable
	}
	payID, err := randomID("sim_pay_")
	if err != nil {
		return Done{}, err
	}
	if req.Outcome == "failed" {
		if err := s.Store.MarkFailed(ctx, req.ProviderOrderID, payID, "Declined in the test window"); err != nil {
			return Done{}, err
		}
		return Done{}, ErrNotPaid
	}
	// The amount is the payment's own (0 here means "as recorded"): the simulator never takes a number from the browser.
	return s.paid(ctx, Capture{ProviderOrderID: req.ProviderOrderID, ProviderPaymentID: payID, Method: "test", Currency: "INR"})
}

// Webhook handles one Razorpay webhook. A wrong signature is refused before anything is read. Each event is
// handled once; a repeat after it was handled is ignored, and a repeat of one that failed is tried again.
func (s *Service) Webhook(ctx context.Context, body []byte, signature, eventID string) error {
	rz, err := s.keys(ctx)
	if err != nil {
		return err
	}
	if rz == nil {
		return payments.ErrBadSignal
	}
	ev, err := rz.ParseWebhook(body, signature)
	if err != nil {
		return err
	}
	if !eventRe.MatchString(eventID) {
		return ErrBadRequest
	}
	if seen, err := s.Store.EventSeen(ctx, payments.EngineRazorpay, eventID); err != nil {
		return err
	} else if seen {
		return nil
	}
	switch ev.Kind {
	case "payment.captured":
		if _, err := s.paid(ctx, Capture{ProviderOrderID: ev.Payment.OrderID, ProviderPaymentID: ev.Payment.ID, Method: ev.Payment.Method, AmountPaise: ev.Payment.AmountPaise, Currency: ev.Payment.Currency}); err != nil && !errors.Is(err, ErrNotFound) {
			return err
		}
	case "payment.authorized":
		if _, err := s.settle(ctx, rz, ev.Payment); err != nil && !errors.Is(err, ErrNotFound) && !errors.Is(err, ErrNotPaid) {
			return err
		}
	case "payment.failed":
		if err := s.Store.MarkFailed(ctx, ev.Payment.OrderID, ev.Payment.ID, ev.Payment.Reason); err != nil && !errors.Is(err, ErrNotFound) {
			return err
		}
	case "refund.processed", "refund.failed":
		status := strings.TrimPrefix(ev.Kind, "refund.")
		if err := s.Store.SetRefundByProvider(ctx, ev.Refund.ID, ev.Refund.PaymentID, status); err != nil {
			return err
		}
	}
	return s.Store.RecordEvent(ctx, payments.EngineRazorpay, eventID, ev.Kind)
}

// Refund cancels a paid order that is not packed yet and refunds it in full (Mission Control's Cancel and refund,
// and calling off a batch). Actor is "mc:" and the staff id. A repeat finds the refund already made.
func (s *Service) Refund(ctx context.Context, orderID, reason, actor string) (RefundRow, error) {
	if !uuidRe.MatchString(orderID) || strings.TrimSpace(reason) == "" || len(reason) > 300 {
		return RefundRow{}, ErrBadRequest
	}
	o, err := s.Store.OrderForRefund(ctx, orderID)
	if err != nil {
		return RefundRow{}, err
	}
	paid, ok, err := s.Store.CapturedPayment(ctx, orderID)
	if err != nil {
		return RefundRow{}, err
	}
	if !ok {
		return RefundRow{}, ErrCannotRefund
	}
	if o.Status != "paid" && o.Status != "cancelled" {
		return RefundRow{}, ErrCannotRefund
	}
	// Checked again under the order's lock: packed in the meantime is refused.
	if err := s.Store.CancelPaid(ctx, orderID, strings.TrimSpace(reason)); err != nil {
		return RefundRow{}, err
	}
	return s.refund(ctx, orderID, paid, strings.TrimSpace(reason), actor)
}

// refund writes the refund row (one live refund per payment) and sends it to the engine.
func (s *Service) refund(ctx context.Context, orderID string, p Paid, reason, actor string) (RefundRow, error) {
	row, err := s.Store.StartRefund(ctx, orderID, p.PaymentID, p.Amount, reason, actor)
	if err != nil {
		return RefundRow{}, err
	}
	if row.Status == "processed" || (!row.Created && row.Provider != "") {
		return row, nil
	}
	if p.Engine == payments.EngineSimulator {
		id, err := randomID("sim_rfnd_")
		if err != nil {
			return row, err
		}
		row.Status, row.Provider = "processed", id
		return row, s.Store.SetRefund(ctx, row.ID, row.Status, id)
	}
	rz, err := s.keys(ctx)
	if err != nil || rz == nil || rz.Mode() != p.Mode {
		// The keys changed since the payment (test keys now, a live payment then): it waits for the right keys.
		return row, ErrRefundNotReady
	}
	out, err := rz.RefundPayment(ctx, p.ProviderPaymentID, p.Amount, row.ID)
	if errors.Is(err, payments.ErrRefused) {
		// Refused because it was refunded already (a send whose answer was lost): then it is done, not failed.
		if again, ferr := rz.FetchPayment(ctx, p.ProviderPaymentID); ferr == nil && again.Status == "refunded" {
			row.Status = "processed"
			return row, s.Store.SetRefund(ctx, row.ID, "processed", "")
		}
	}
	switch {
	case errors.Is(err, payments.ErrRefused):
		row.Status = "failed"
		if serr := s.Store.SetRefund(ctx, row.ID, "failed", ""); serr != nil {
			return row, serr
		}
		return row, ErrRefundNotReady
	case err != nil:
		return row, ErrRefundNotReady
	}
	status := "pending"
	if out.Status == "processed" {
		status = "processed"
	}
	row.Status, row.Provider = status, out.ID
	return row, s.Store.SetRefund(ctx, row.ID, status, out.ID)
}

// StaleAfter is how long after its hold an unpaid order is let go. A payment arriving later is refunded.
const StaleAfter = 45 * time.Minute

// Sweep cancels orders that were never paid, so their held stock goes back, and sends again any refund that was
// written but never reached the engine. It answers how many orders it let go.
func (s *Service) Sweep(ctx context.Context) (int, error) {
	stuck, err := s.Store.StuckRefunds(ctx, s.now().Add(-2*time.Minute))
	if err != nil {
		return 0, err
	}
	for _, r := range stuck {
		if _, err := s.refund(ctx, r.OrderID, r.Paid, r.Reason, r.Actor); err != nil {
			slog.WarnContext(ctx, "A refund is still waiting to be sent", "order_id", r.OrderID, "error", err)
		}
	}
	ids, err := s.Store.StaleOrders(ctx, s.now().Add(-StaleAfter))
	if err != nil {
		return 0, err
	}
	n := 0
	for _, id := range ids {
		done, err := s.Store.CancelUnpaid(ctx, id, "Payment not received in time")
		if err != nil {
			slog.WarnContext(ctx, "Could not let an unpaid order go", "order_id", id, "error", err)
			continue
		}
		if done {
			n++
		}
	}
	return n, nil
}
