package checkout

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
)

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
	// The shopper's open request, if any, is now accepted. Missed here, the sweep closes it (the order is cancelled).
	if _, err := s.Store.CloseCancelRequest(ctx, orderID, "accepted", actor, ""); err != nil {
		slog.WarnContext(ctx, "The cancel request was not closed, the sweep will", "order_id", orderID, "error", err)
	}
	row, err := s.refund(ctx, orderID, paid, strings.TrimSpace(reason), actor)
	if row.Created && row.First {
		// The first Cancel and refund tells the shopper; a repeat from Mission Control finds the same refund and stays quiet.
		s.notify(ctx, orderID, MailCancelled)
	}
	return row, err
}

// RefundReturned refunds in full an order that left us and was refunded after (13b-3d): it came back to us, or the
// courier lost it. Mission Control has moved the order to returned and issued its credit note in its own save, so
// this only refunds and tells the shopper which of the two happened. A repeat finds the refund already made.
func (s *Service) RefundReturned(ctx context.Context, orderID, reason, actor, after string) (RefundRow, error) {
	mail := map[string]string{"came_back": MailCameBack, "lost": MailLost}[after]
	if !uuidRe.MatchString(orderID) || mail == "" || strings.TrimSpace(reason) == "" || len(reason) > 300 {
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
	if !ok || o.Status != "returned" {
		return RefundRow{}, ErrCannotRefund
	}
	row, err := s.refund(ctx, orderID, paid, strings.TrimSpace(reason), actor)
	// Once: a repeat finds the same refund, and one sent again after a failed refund is not the first.
	if row.Created && row.First {
		s.notify(ctx, orderID, mail)
	}
	return row, err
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
	return s.send(ctx, orderID, row, p)
}

// send asks the engine to give back a refund row's money (p.Amount, the refund's own amount). A row sent before (a
// retry, or the sweep) is first looked for in Razorpay by its receipt, so a send whose answer was lost never gives
// the money back twice.
func (s *Service) send(ctx context.Context, orderID string, row RefundRow, p Paid) (RefundRow, error) {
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
	if !row.Created {
		if got, ok, err := rz.FindRefund(ctx, p.ProviderPaymentID, row.ID); err == nil && ok {
			row.Status, row.Provider = map[bool]string{true: "processed", false: "pending"}[got.Status == "processed"], got.ID
			return row, s.Store.SetRefund(ctx, row.ID, row.Status, got.ID)
		}
	}
	out, err := rz.RefundPayment(ctx, p.ProviderPaymentID, p.Amount, row.ID)
	if errors.Is(err, payments.ErrRefused) {
		// Refused because it was refunded already (a send whose answer was lost): then it is done.
		if again, ferr := rz.FetchPayment(ctx, p.ProviderPaymentID); ferr == nil && again.Status == "refunded" {
			row.Status = "processed"
			return row, s.Store.SetRefund(ctx, row.ID, "processed", "")
		}
		// Any other refusal (a low balance, a payment just settling) is never taken as final: the refund stays
		// waiting and the sweep sends it again, so money taken always goes back.
		slog.WarnContext(ctx, "Razorpay refused a refund for now, it will be sent again", "order_id", orderID, "error", err)
	}
	if err != nil {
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

// Sweep cancels orders that were never paid, so their held stock goes back, accepts requests to cancel nobody acted
// on for a day, and sends again any refund that was written but never reached the engine. It answers how many orders
// it changed (let go or cancelled on request).
func (s *Service) Sweep(ctx context.Context) (int, error) {
	stuck, err := s.Store.StuckRefunds(ctx, s.now().Add(-2*time.Minute))
	if err != nil {
		return 0, err
	}
	for _, r := range stuck {
		mine, err := s.Store.ClaimRefund(ctx, r.ID, s.now().Add(-2*time.Minute))
		if err != nil || !mine {
			continue // another sweep is sending it
		}
		// The row is there already (a whole order's, or a return's): only its sending is done again.
		if _, err := s.send(ctx, r.OrderID, RefundRow{ID: r.ID, Status: "pending"}, r.Paid); err != nil {
			slog.WarnContext(ctx, "A refund is still waiting to be sent", "order_id", r.OrderID, "error", err)
		}
	}
	// Requests nobody acted on for a day are accepted, so a full refund before dispatch always holds.
	accepted, err := s.acceptDue(ctx)
	if err != nil {
		slog.WarnContext(ctx, "Some cancel requests could not be settled, the next sweep tries again", "error", err)
	} else if accepted > 0 {
		slog.InfoContext(ctx, "Cancel requests accepted after 24 hours and refunded in full", "orders", accepted)
	}
	ids, err := s.Store.StaleOrders(ctx, s.now().Add(-StaleAfter))
	if err != nil {
		return accepted, err
	}
	n := accepted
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
