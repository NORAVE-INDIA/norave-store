package checkout

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Settling a return or exchange (Phase 5b5, PHASE-5B-RETURNS-PLAN.md). Once its pieces are back and checked, Mission
// Control settles a request, each piece one way:
//   - refund: only what was paid for it (its code's saving taken off), several refunds on one payment, never past it;
//   - new_size: the size held for it is sent on the exchange order, nothing to pay;
//   - send_back: a piece that came back not fine goes back to the shopper as it came, with the team's reason.
//
// One save writes the refund row, each piece's outcome and the exchange order (its own number, paid at once, which
// takes the held sizes out of stock); a held size not sent goes back on sale. The refund then goes to the engine and
// the shopper is emailed what happens to each piece. Asked again, it answers what was settled and finishes a refund
// that did not reach the engine.

// MailReturnSettled tells the shopper what happens to each piece of their request (5b5).
const MailReturnSettled = "return_settled"

var (
	// ErrSettleMoved means the request is not back with us and waiting to be settled, or was refused or called off.
	ErrSettleMoved = errors.New("checkout: the request is not waiting to be settled")
	// ErrSettleClash means the new size of one piece and another piece sent back are the same size of the same piece.
	ErrSettleClash = errors.New("checkout: one size twice on the exchange order")
	// ErrRefundTooMuch means the refund would take the payment past what was paid.
	ErrRefundTooMuch = errors.New("checkout: the refund is more than what was paid")
)

// SettleAsk is Mission Control's settle: who, each piece's outcome, and why a piece is sent back.
type SettleAsk struct {
	Actor          string       `json:"actor" validate:"required"`
	Lines          []SettleLine `json:"lines" validate:"required,min=1,max=10,dive"`
	SendBackReason string       `json:"send_back_reason" validate:"max=2000"`
}

// SettleLine is one piece of the request (its return line) and what happens to it.
type SettleLine struct {
	Line    string `json:"line" validate:"required"`
	Outcome string `json:"outcome" validate:"required,oneof=refund new_size send_back"`
}

// Settled is what was settled: the request's step, the refund and its step, the exchange order and each outcome.
type Settled struct {
	State          string       `json:"state"`
	RefundPaise    int64        `json:"refund_paise"`
	Refund         string       `json:"refund"` // pending, processed, failed or "" when nothing is refunded
	ExchangeNumber string       `json:"exchange_number"`
	Lines          []SettleLine `json:"lines"`
	// Again: it was settled before, and this only answered (and finished its refund).
	Again bool `json:"again"`
}

// settleRecord is a settle as saved, with the refund still to send to the engine.
type settleRecord struct {
	Settled
	OrderNumber string
	RefundRow   RefundRow
	Paid        Paid // Amount is the refund's
}

// pieceRefund is what refunding q of the bought pieces of a line gives back: their share of what was paid for the
// line, and when they are its last pieces, everything not refunded before, so the line never gives back a paisa more.
func pieceRefund(paid int64, bought, q, priorPieces int32, priorPaise int64) int64 {
	if bought <= 0 || q <= 0 {
		return 0
	}
	if priorPieces+q >= bought {
		return max(paid-priorPaise, 0)
	}
	return paid * int64(q) / int64(bought)
}

// pieceSaving is a line's code saving for q of its bought pieces, in whole rupees like every saving.
func pieceSaving(discount int64, bought, q int32) int64 {
	if bought <= 0 || q >= bought {
		return discount
	}
	return discount * int64(q) / int64(bought) / 100 * 100
}

// settleState is the request's last step: refunded or exchanged when every piece went that way, else settled.
func settleState(lines []SettleLine) string {
	all := func(o string) bool {
		for _, l := range lines {
			if l.Outcome != o {
				return false
			}
		}
		return true
	}
	switch {
	case all("refund"):
		return "refunded"
	case all("new_size"):
		return "exchanged"
	}
	return "settled"
}

// TeamSettleReturn settles a request that is back and checked (5b5). See the top of this file.
func (b *Book) TeamSettleReturn(ctx context.Context, orderID, number string, in SettleAsk) (Settled, error) {
	number, reason := strings.ToUpper(strings.TrimSpace(number)), strings.TrimSpace(in.SendBackReason)
	if !uuidRe.MatchString(orderID) || !returnNumberRe.MatchString(number) || !actorRe.MatchString(in.Actor) ||
		!strings.HasPrefix(in.Actor, "mc:") || len(in.Lines) == 0 || len(in.Lines) > 10 {
		return Settled{}, ErrBadRequest
	}
	seen, sendBack := map[string]bool{}, false
	for i, l := range in.Lines {
		l.Line = strings.ToLower(l.Line)
		if !uuidRe.MatchString(l.Line) || seen[l.Line] || (l.Outcome != "refund" && l.Outcome != "new_size" && l.Outcome != "send_back") {
			return Settled{}, ErrBadRequest
		}
		seen[l.Line], in.Lines[i] = true, l
		sendBack = sendBack || l.Outcome == "send_back"
	}
	if !sendBack {
		reason = ""
	} else if reason == "" || utf8.RuneCountInString(reason) > MaxRefuseReason {
		return Settled{}, ErrBadRequest
	}
	rec, err := b.Records.SettleReturn(ctx, orderID, number, in.Actor, in.Lines, reason)
	if err != nil {
		return Settled{}, err
	}
	out := rec.Settled
	if rec.RefundRow.ID != "" && rec.RefundRow.Status != "processed" && rec.RefundRow.Provider == "" {
		row, err := b.send(ctx, orderID, rec.RefundRow, rec.Paid)
		if err != nil {
			// The settle stands; the sweep sends the refund again, so the money always goes back.
			slog.WarnContext(ctx, "A return's refund is waiting to be sent", "order", rec.OrderNumber, "return", number, "error", err)
		}
		out.Refund = row.Status
	}
	slog.InfoContext(ctx, "A return or exchange was settled", "order", rec.OrderNumber, "return", number, "step", out.State,
		"refund_paise", out.RefundPaise, "exchange", out.ExchangeNumber, "again", out.Again)
	if !out.Again {
		b.notify(ctx, orderID, MailReturnSettled)
	} else if b.Changed != nil {
		b.Changed(ctx, orderID)
	}
	return out, nil
}

// SettleReturn implements Records: the whole settle in one transaction (see the top of this file).
func (s PGStore) SettleReturn(ctx context.Context, orderID, number, actor string, lines []SettleLine, reason string) (settleRecord, error) {
	var rec settleRecord
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		req, err := q.LockReturnToSettle(ctx, dbq.LockReturnToSettleParams{OrderID: uid(orderID), Number: number})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock return: %w", err)
		}
		rec.OrderNumber = req.OrderNumber
		rows, err := q.ReturnLinesToSettle(ctx, req.ID)
		if err != nil {
			return fmt.Errorf("read return lines: %w", err)
		}
		switch req.State {
		case "refunded", "exchanged", "settled":
			return settledBefore(ctx, q, req, rows, &rec)
		case "arrived":
		default:
			return ErrSettleMoved
		}
		byLine := make(map[string]string, len(lines))
		for _, l := range lines {
			byLine[l.Line] = l.Outcome
		}
		if len(byLine) != len(rows) {
			return ErrBadRequest // every piece is settled together, each once
		}
		var refund, subtotal int64
		exchangeLines := []dbq.InsertExchangeLineParams{}
		variants := map[string]bool{}
		for _, r := range rows {
			outcome, ok := byLine[idOf(r.ID)]
			if !ok || (outcome == "new_size" && (r.Reason != "size" || !r.HoldID.Valid)) {
				return ErrBadRequest
			}
			var paise int64
			switch outcome {
			case "refund":
				before, err := q.RefundedBefore(ctx, dbq.RefundedBeforeParams{OrderLineID: r.OrderLineID, RequestID: req.ID})
				if err != nil {
					return fmt.Errorf("read earlier refunds: %w", err)
				}
				paise = pieceRefund(r.LineTotalPaise-r.DiscountPaise, r.Bought, r.Quantity, before.Pieces, before.Paise)
				refund += paise
			default: // new_size, send_back: a piece on the exchange order
				line := exchangeLine(r, outcome)
				if variants[idOf(line.VariantID)] {
					return ErrSettleClash
				}
				variants[idOf(line.VariantID)] = true
				subtotal += line.LineTotalPaise
				exchangeLines = append(exchangeLines, line)
			}
			if err := q.SetReturnLineOutcome(ctx, dbq.SetReturnLineOutcomeParams{Outcome: outcome, RefundPaise: paise, ID: r.ID}); err != nil {
				return fmt.Errorf("set outcome: %w", err)
			}
		}
		if refund > 0 {
			if rec.RefundRow, rec.Paid, err = returnRefund(ctx, q, orderID, req.ID, refund, actor, "Return "+number+" of order "+req.OrderNumber); err != nil {
				return err
			}
		}
		if len(exchangeLines) > 0 {
			if rec.ExchangeNumber, err = exchangeOrder(ctx, q, orderID, req.ID, exchangeLines, subtotal, req.OrderNumber, number); err != nil {
				return err
			}
		}
		rec.State, rec.RefundPaise, rec.Lines, rec.Refund = settleState(lines), refund, lines, rec.RefundRow.Status
		if err := q.SettleReturn(ctx, dbq.SettleReturnParams{State: rec.State, Actor: actor, SendBackReason: reason, ID: req.ID}); err != nil {
			return fmt.Errorf("settle return: %w", err)
		}
		// A size held for a piece settled another way goes back on sale.
		for _, r := range rows {
			if r.HoldID.Valid && byLine[idOf(r.ID)] != "new_size" {
				if _, err := q.ReleaseSettledHold(ctx, r.ID); err != nil {
					return fmt.Errorf("release a held size: %w", err)
				}
			}
		}
		return nil
	})
	return rec, err
}

// exchangeLine is a piece on the exchange order: its new size under the size's hold, or the piece itself sent back
// as it came (no hold: it never went back in stock). The price is the first order's and so is its share of the saving.
func exchangeLine(r dbq.ReturnLinesToSettleRow, outcome string) dbq.InsertExchangeLineParams {
	line := dbq.InsertExchangeLineParams{VariantID: r.VariantID, ProductName: r.ProductName, Sku: r.Sku, Size: r.Size,
		Colour: r.Colour, ImageKey: r.ImageKey, UnitPricePaise: r.UnitPricePaise, Quantity: r.Quantity,
		LineTotalPaise: r.UnitPricePaise * int64(r.Quantity), DiscountPaise: pieceSaving(r.DiscountPaise, r.Bought, r.Quantity),
		SentBack: outcome == "send_back"}
	if outcome == "new_size" {
		line.VariantID, line.ReservationID, line.Size, line.Sku = r.NewVariantID, r.HoldID, r.NewSize, nonEmpty(r.NewSku, r.Sku)[0]
	}
	return line
}

// settledBefore answers a request settled already: what was settled, and its refund when one is still to send.
func settledBefore(ctx context.Context, q *dbq.Queries, req dbq.LockReturnToSettleRow, rows []dbq.ReturnLinesToSettleRow, rec *settleRecord) error {
	rec.State, rec.Again, rec.Lines = req.State, true, make([]SettleLine, 0, len(rows))
	for _, r := range rows {
		rec.Lines = append(rec.Lines, SettleLine{Line: idOf(r.ID), Outcome: r.Outcome})
		rec.RefundPaise += r.RefundPaise
	}
	if req.ExchangeOrderID.Valid {
		if n, err := q.OrderNumberOf(ctx, req.ExchangeOrderID); err == nil {
			rec.ExchangeNumber = n
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("read exchange order: %w", err)
		}
	}
	f, err := q.ReturnRefund(ctx, req.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read return refund: %w", err)
	}
	rec.Refund = f.Status
	rec.RefundRow = RefundRow{ID: idOf(f.ID), Status: f.Status, Provider: deref(f.ProviderRefundID)}
	rec.Paid = Paid{PaymentID: idOf(f.PaymentID), Engine: f.Engine, Mode: f.Mode, ProviderPaymentID: f.ProviderPaymentID, Amount: f.AmountPaise}
	return nil
}

// returnRefund writes a request's refund on the order's payment, under the payment's lock, refused when it would
// take the payment past what was paid. A return refund takes no refund voucher: the order was invoiced at packing,
// and Mission Control's credit note reduces that invoice.
func returnRefund(ctx context.Context, q *dbq.Queries, orderID string, requestID pgtype.UUID, amount int64, actor, reason string) (RefundRow, Paid, error) {
	p, err := q.CapturedPaymentForOrder(ctx, uid(orderID))
	if errors.Is(err, pgx.ErrNoRows) {
		return RefundRow{}, Paid{}, ErrCannotRefund
	}
	if err != nil {
		return RefundRow{}, Paid{}, fmt.Errorf("read payment: %w", err)
	}
	if _, err := q.LockPayment(ctx, p.ID); err != nil {
		return RefundRow{}, Paid{}, fmt.Errorf("lock payment: %w", err)
	}
	before, err := q.RefundedOfPayment(ctx, p.ID)
	if err != nil {
		return RefundRow{}, Paid{}, fmt.Errorf("read refunds: %w", err)
	}
	if before+amount > p.AmountPaise {
		return RefundRow{}, Paid{}, ErrRefundTooMuch
	}
	id, err := q.InsertReturnRefund(ctx, dbq.InsertReturnRefundParams{OrderID: uid(orderID), PaymentID: p.ID, AmountPaise: amount,
		Reason: reason, Actor: actor, ReturnID: requestID})
	if err != nil {
		return RefundRow{}, Paid{}, fmt.Errorf("insert refund: %w", err)
	}
	return RefundRow{ID: idOf(id), Status: "pending", Created: true, First: true},
		Paid{PaymentID: idOf(p.ID), Engine: p.Engine, Mode: p.Mode, ProviderPaymentID: deref(p.ProviderPaymentID), Amount: amount}, nil
}

// exchangeOrder makes the exchange order under the id its sizes are held for, and pays it at once (nothing to pay),
// which takes the held sizes out of stock. A size whose hold lapsed and was taken meanwhile is gone.
func exchangeOrder(ctx context.Context, q *dbq.Queries, orderID string, requestID pgtype.UUID, lines []dbq.InsertExchangeLineParams,
	subtotal int64, orderNumber, number string) (string, error) {
	id, err := q.ExchangeOrderID(ctx, requestID)
	if err != nil {
		return "", fmt.Errorf("exchange order id: %w", err)
	}
	n, err := q.InsertExchangeOrder(ctx, dbq.InsertExchangeOrderParams{ID: id, SubtotalPaise: subtotal, FirstOrderID: uid(orderID)})
	if err != nil {
		return "", fmt.Errorf("insert exchange order: %w", err)
	}
	for _, l := range lines {
		l.OrderID = id
		if err := q.InsertExchangeLine(ctx, l); err != nil {
			return "", fmt.Errorf("insert exchange line: %w", err)
		}
	}
	_, err = q.PayExchangeOrder(ctx, dbq.PayExchangeOrderParams{OrderID: id, Note: "Exchange for " + orderNumber + ", " + number})
	switch dbCode(err) {
	case "OUT_OF_STOCK", "VARIANT_UNAVAILABLE":
		return "", ErrSizeGone
	}
	if err != nil {
		return "", fmt.Errorf("pay exchange order: %w", err)
	}
	return n, nil
}

// settledText is what happens to each piece, as the settled email tells the shopper: the refund in one line, then
// each new size and each piece sent back, one paragraph each.
func settledText(r ReturnRequest) string {
	var refunded []string
	var paise int64
	parts := []string{}
	for _, p := range r.Lines {
		piece := p.Name
		if p.Size != "" {
			piece += ", " + p.Size
		}
		switch p.Outcome {
		case "refund":
			refunded, paise = append(refunded, piece), paise+p.RefundPaise
		case "new_size":
			line := "Your " + p.Name + " in size " + p.NewSize + " leaves us soon"
			if r.ExchangeNumber != "" {
				line += " as order " + r.ExchangeNumber
			}
			parts = append(parts, line+". Its tracking number follows by email.")
		case "send_back":
			line := "Your " + piece + " comes back to you as it reached us."
			if r.SendBackReason != "" {
				line += " " + r.SendBackReason
			}
			parts = append(parts, line)
		}
	}
	if len(refunded) > 0 {
		names := refunded[0]
		if n := len(refunded); n > 1 {
			names = strings.Join(refunded[:n-1], ", ") + " and " + refunded[n-1]
		}
		parts = append([]string{rupees(paise) + " for " + names + " goes back to the way you paid, within 5 to 7 working days."}, parts...)
	}
	return strings.Join(parts, "\n\n")
}
