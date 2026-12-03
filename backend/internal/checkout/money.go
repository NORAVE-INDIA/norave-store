package checkout

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"log/slog"
	"strings"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
)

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
		// Never take money for an order that cannot be filled: an authorised payment left alone is given back by
		// the bank on its own.
		ok, err := s.Store.Payable(ctx, p.OrderID, p.AmountPaise)
		if err != nil {
			return Done{}, err
		}
		if !ok || p.Currency != "INR" {
			slog.WarnContext(ctx, "An authorised payment was left untaken: its order is not waiting or the amount differs", "payment", p.ID)
			return Done{}, ErrNotPaid
		}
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
		s.notify(ctx, r.OrderID, MailPaid)
		return Done{OrderNumber: r.Number, Paid: true}, nil
	case OutcomeAlready:
		return Done{OrderNumber: r.Number, Paid: true}, nil
	}
	slog.WarnContext(ctx, "Money taken for an order that cannot be filled, refunding it in full", "order", r.Number, "why", r.Why)
	row, err := s.refund(ctx, r.OrderID, Paid{PaymentID: r.PaymentID, Engine: r.Engine, Mode: r.Mode, ProviderPaymentID: c.ProviderPaymentID, Amount: r.Amount}, r.Why, "store")
	if err != nil {
		// The refund row stays pending and is sent again; the shopper is told it is on its way.
		slog.ErrorContext(ctx, "The automatic refund could not be sent yet", "order", r.Number, "error", err)
	}
	if row.Created && row.First {
		// Only the first time: a repeat of the return or the webhook finds the same refund, and an order cancelled
		// from Mission Control already got its own email.
		s.notify(ctx, r.OrderID, MailUnfilled)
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
// handled once, known by a hash of its signed body (Razorpay sends a retry with the same body); a repeat after it
// was handled is ignored, and a repeat of one that failed is tried again.
func (s *Service) Webhook(ctx context.Context, body []byte, signature string) error {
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
	sum := sha256.Sum256(body)
	eventID := hex.EncodeToString(sum[:])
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
		orders, err := s.Store.SetRefundByProvider(ctx, ev.Refund.ID, ev.Refund.PaymentID, status)
		if err != nil {
			return err
		}
		for _, id := range orders {
			if s.Changed != nil {
				s.Changed(ctx, id)
			}
		}
	}
	return s.Store.RecordEvent(ctx, payments.EngineRazorpay, eventID, ev.Kind)
}
