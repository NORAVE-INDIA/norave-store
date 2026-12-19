package checkout

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// PGStore keeps orders, payments and refunds in the commerce schema through the store's login.
type PGStore struct {
	Pool *pgxpool.Pool
	// MediaBase is the media host checkout's line pictures are built from, as for the bag.
	MediaBase string
}

func (s PGStore) inTx(ctx context.Context, fn func(q *dbq.Queries) error) error {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(dbq.New(tx)); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

func (s PGStore) q() *dbq.Queries { return dbq.New(s.Pool) }

func uid(s string) pgtype.UUID {
	u, _ := visits.ParseUUID(s)
	return u
}

func nuid(s string) pgtype.UUID {
	if s == "" {
		return pgtype.UUID{}
	}
	return uid(s)
}

func idOf(u pgtype.UUID) string { return visits.FormatUUID(u) }

func ptr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

// dbCode is the MESSAGE of a refusal raised by a database function (BATCH_FULL, OUT_OF_STOCK...), "" otherwise.
func dbCode(err error) string {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && strings.HasPrefix(pg.Code, "NR") {
		return pg.Message
	}
	return ""
}

// unfillable are the refusals that mean the pieces are no longer there to sell.
var unfillable = map[string]string{
	"OUT_OF_STOCK":          "This piece is no longer available. Your payment will be returned to you in full.",
	"BATCH_FULL":            "This batch is now complete. Your payment will be returned to you in full.",
	"BATCH_CLOSED":          "This batch has now closed. Your payment will be returned to you in full.",
	"VARIANT_UNAVAILABLE":   "This piece has been withdrawn from the collection for now. Your payment will be returned to you in full.",
	"RESERVATION_NOT_FOUND": "The time reserved for your pieces has passed. Your payment will be returned to you in full.",
}

// Shopper implements Store.
func (s PGStore) Shopper(ctx context.Context, tokenHash []byte) (Shopper, error) {
	r, err := s.q().CheckoutShopper(ctx, tokenHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Shopper{}, ErrSignedOut
	}
	if err != nil {
		return Shopper{}, fmt.Errorf("read shopper: %w", err)
	}
	return Shopper{CustomerID: idOf(r.CustomerID), Email: r.Email, Name: r.FullName}, nil
}

// Addresses implements Store.
func (s PGStore) Addresses(ctx context.Context, tokenHash []byte) ([]Address, error) {
	rows, err := s.q().ShopperAddresses(ctx, tokenHash)
	if err != nil {
		return nil, fmt.Errorf("read addresses: %w", err)
	}
	out := make([]Address, 0, len(rows))
	for _, r := range rows {
		out = append(out, Address{ID: idOf(r.ID), FullName: r.FullName, Phone: r.Phone, Line1: r.Line1, Line2: r.Line2,
			Landmark: r.Landmark, City: r.City, StateCode: r.StateCode, Pincode: r.Pincode, Note: r.Note, GSTIN: r.Gstin,
			IsDefault: r.IsDefault})
	}
	return out, nil
}

// MarkAddressUsed implements Store.
func (s PGStore) MarkAddressUsed(ctx context.Context, tokenHash []byte, id string) error {
	_, err := s.q().AddressUsed(ctx, dbq.AddressUsedParams{TokenHash: tokenHash, ID: uid(id)})
	return err
}

// DeliveryWindow implements Store: the window and courier days from Mission Control, or the default when there is none or it cannot
// be read (for example while Mission Control's migration has not reached this database yet), so checkout never
// stops over the promise's words.
func (s PGStore) DeliveryWindow(ctx context.Context) (DeliveryWindow, error) {
	r, err := s.q().GetDeliveryWindow(ctx)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		slog.WarnContext(ctx, "Checkout could not read the delivery window, using 2 to 4 working days", "error", err)
	}
	if err != nil || r.ReadyMinDays == nil || r.ReadyMaxDays == nil || *r.ReadyMinDays < 1 || *r.ReadyMaxDays < *r.ReadyMinDays {
		return DefaultWindow, nil
	}
	w := DeliveryWindow{Min: int(*r.ReadyMinDays), Max: int(*r.ReadyMaxDays)}
	// The courier days (19f3); missing or odd ones leave 0, which Arrival reads as the default 3 to 7.
	if r.CourierMinDays != nil && r.CourierMaxDays != nil && *r.CourierMinDays >= 1 && *r.CourierMaxDays >= *r.CourierMinDays {
		w.CourierMin, w.CourierMax = int(*r.CourierMinDays), int(*r.CourierMaxDays)
	}
	return w, nil
}

// BagLines implements Store.
func (s PGStore) BagLines(ctx context.Context, customerID string) ([]BagLine, error) {
	rows, err := s.q().CheckoutLines(ctx, uid(customerID))
	if err != nil {
		return nil, fmt.Errorf("read bag for checkout: %w", err)
	}
	out := make([]BagLine, 0, len(rows))
	for _, r := range rows {
		l := BagLine{ID: idOf(r.ID), ProductID: r.ProductID, VariantID: idOf(r.VariantID), Quantity: int(r.Quantity), Slug: r.Slug, Name: r.Name, SKU: r.Sku,
			Size: r.Size, Colour: r.Colour, SellState: r.SellState, PricePaise: r.PricePaise, Available: int(r.Available),
			BatchLeft: int(r.BatchLeft)}
		if r.BatchID.Valid {
			l.BatchID = idOf(r.BatchID)
		}
		if r.BatchNumber != nil {
			l.BatchNo = int(*r.BatchNumber)
		}
		if r.BatchDispatchBy.Valid {
			d := r.BatchDispatchBy.Time
			l.DispatchBy = &d
		}
		if r.ImageVariants != nil && r.ImageWidth != nil && r.ImageHeight != nil {
			alt := ""
			if r.ImageAlt != nil {
				alt = *r.ImageAlt
			}
			l.Image = catalog.CardImage(s.MediaBase, alt, int(*r.ImageWidth), int(*r.ImageHeight), r.ImageVariants)
		}
		out = append(out, l)
	}
	return out, nil
}

// OrderByKey implements Store.
func (s PGStore) OrderByKey(ctx context.Context, customerID, key string) (OrderRef, bool, error) {
	r, err := s.q().OrderByIdempotencyKey(ctx, dbq.OrderByIdempotencyKeyParams{CustomerID: uid(customerID), IdempotencyKey: &key})
	if errors.Is(err, pgx.ErrNoRows) {
		return OrderRef{}, false, nil
	}
	if err != nil {
		return OrderRef{}, false, fmt.Errorf("find order by key: %w", err)
	}
	ref := OrderRef{ID: idOf(r.ID), Number: r.Number, Status: r.Status, Total: r.TotalPaise, Engine: r.PayEngine, Mode: r.PayMode, ShipTo: r.ShipTo}
	if r.HoldExpiresAt.Valid {
		ref.HoldUntil = r.HoldExpiresAt.Time
	}
	return ref, true, nil
}

// CreateOrder implements Store.
func (s PGStore) CreateOrder(ctx context.Context, o NewOrder) (OrderRef, error) {
	var ref OrderRef
	// The lines' savings must make up the order's, or the order is never written (Phase 7).
	var lineSavings int64
	for _, l := range o.Plan.Lines {
		lineSavings += l.DiscountPaise
	}
	if lineSavings != o.Plan.DiscountPaise || o.Plan.TotalPaise != o.Plan.SubtotalPaise-o.Plan.DiscountPaise {
		return OrderRef{}, fmt.Errorf("the plan's savings do not add up: lines %d, order %d", lineSavings, o.Plan.DiscountPaise)
	}
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		a := o.Address
		engine, mode := o.Engine.Name, o.Engine.Mode
		var codeID pgtype.UUID
		var codeText *string
		if c := o.Plan.CodeRef; c != nil {
			// Under the code's lock, so two shoppers never take its last use; the count includes this shopper's own.
			if err := checkCodeUses(ctx, q, *c, uid(o.Shopper.CustomerID), pgtype.UUID{}, false, true); err != nil {
				return err
			}
			codeID, codeText = uid(c.ID), &c.Text
		}
		row, err := q.InsertOrder(ctx, dbq.InsertOrderParams{
			CustomerID: uid(o.Shopper.CustomerID), Email: o.Shopper.Email,
			SubtotalPaise: o.Plan.SubtotalPaise, DiscountPaise: o.Plan.DiscountPaise, TotalPaise: o.Plan.TotalPaise,
			CodeID: codeID, Code: codeText,
			ShipName: ptr(a.FullName), ShipPhone: ptr(a.Phone), ShipLine1: ptr(a.Line1), ShipLine2: ptr(a.Line2),
			ShipLandmark: ptr(a.Landmark), ShipCity: ptr(a.City), ShipStateCode: ptr(a.StateCode),
			ShipPincode: ptr(a.Pincode), ShipNote: ptr(a.Note), Gstin: ptr(a.GSTIN),
			PayEngine: &engine, PayMode: &mode, IsTest: !o.Engine.Live(), IdempotencyKey: &o.Key,
			HoldExpiresAt: pgtype.Timestamptz{Time: o.HoldUntil, Valid: true},
			Gift:          o.Gift, GiftNote: o.GiftNote,
		})
		if err != nil {
			var pg *pgconn.PgError
			if errors.As(err, &pg) && pg.Code == "23505" {
				return errDuplicateKey // the same key twice at the same moment: the other tap made the order
			}
			return fmt.Errorf("insert order: %w", err)
		}
		ref = OrderRef{ID: idOf(row.ID), Number: row.Number, Status: "pending_payment", Total: o.Plan.TotalPaise,
			HoldUntil: o.HoldUntil, Engine: engine, Mode: mode}
		for _, l := range o.Plan.Lines {
			params := dbq.InsertOrderLineParams{
				OrderID: row.ID, VariantID: uid(l.VariantID), ProductName: l.Name, Sku: l.SKU, Size: l.Size,
				Colour: l.Colour, UnitPricePaise: l.PricePaise, Quantity: int32(l.Quantity), LineTotalPaise: l.TotalPaise, DiscountPaise: l.DiscountPaise, //nolint:gosec // 1 to 10, checked by the bag and the database
			}
			if l.Preorder {
				params.BatchID = nuid(l.BatchID)
			}
			if l.DispatchBy != nil {
				params.DispatchBy = pgtype.Date{Time: *l.DispatchBy, Valid: true}
			}
			lineID, err := q.InsertOrderLine(ctx, params)
			if err != nil {
				return fmt.Errorf("insert order line: %w", err)
			}
			if l.Preorder {
				continue
			}
			res, err := q.ReserveStock(ctx, dbq.ReserveStockParams{OrderID: row.ID, VariantID: uid(l.VariantID),
				Quantity: int32(l.Quantity), SessionKey: o.SessionKey, HoldMinutes: int32(HoldFor / time.Minute)}) //nolint:gosec // 1 to 10, checked by the bag and the database
			if err != nil {
				if dbCode(err) != "" {
					return ErrBagChanged
				}
				return fmt.Errorf("hold stock: %w", err)
			}
			if err := q.SetLineReservation(ctx, dbq.SetLineReservationParams{ReservationID: res, ID: lineID}); err != nil {
				return fmt.Errorf("link stock hold: %w", err)
			}
		}
		return nil
	})
	return ref, err
}

// lockOrder takes the order's money step lock and reads the order as it is now.
func lockOrder(ctx context.Context, q *dbq.Queries, orderID pgtype.UUID) (dbq.OrderNowRow, error) {
	if err := q.LockOrderStep(ctx, orderID); err != nil {
		return dbq.OrderNowRow{}, fmt.Errorf("lock order: %w", err)
	}
	now, err := q.OrderNow(ctx, orderID)
	if errors.Is(err, pgx.ErrNoRows) {
		return dbq.OrderNowRow{}, ErrNotFound
	}
	if err != nil {
		return dbq.OrderNowRow{}, fmt.Errorf("read order: %w", err)
	}
	return now, nil
}

// CancelUnpaid implements Store.
func (s PGStore) CancelUnpaid(ctx context.Context, orderID, note string) (bool, error) {
	done := false
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		now, err := lockOrder(ctx, q, uid(orderID))
		if err != nil {
			return err
		}
		if now.Status != "pending_payment" || now.HasCapture {
			return nil // paid a moment ago, or money arrived: never let it go here
		}
		if _, err := q.TransitionOrder(ctx, dbq.TransitionOrderParams{OrderID: uid(orderID), ToStatus: "cancelled", Note: ptr(note)}); err != nil {
			return fmt.Errorf("cancel order: %w", err)
		}
		done = true
		return nil
	})
	return done, err
}

// CancelPaid implements Store.
func (s PGStore) CancelPaid(ctx context.Context, orderID, note string) error {
	return s.inTx(ctx, func(q *dbq.Queries) error {
		now, err := lockOrder(ctx, q, uid(orderID))
		if err != nil {
			return err
		}
		switch now.Status {
		case "cancelled":
			return nil
		case "paid":
		default:
			return ErrCannotRefund
		}
		if _, err := q.TransitionOrder(ctx, dbq.TransitionOrderParams{OrderID: uid(orderID), ToStatus: "cancelled", Note: ptr(note)}); err != nil {
			return fmt.Errorf("cancel order: %w", err)
		}
		return nil
	})
}

// OpenCancelRequest implements Store.
func (s PGStore) OpenCancelRequest(ctx context.Context, orderID, reason string) (bool, error) {
	opened := false
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		now, err := lockOrder(ctx, q, uid(orderID))
		if err != nil {
			return err
		}
		if now.Status != "paid" && now.Status != "packed" {
			return ErrCannotCancel
		}
		if x, err := q.IsExchangeOrder(ctx, uid(orderID)); err != nil || x {
			return cmp.Or(err, ErrCannotCancel)
		}
		n, err := q.OpenCancelRequest(ctx, dbq.OpenCancelRequestParams{OrderID: uid(orderID), Reason: reason})
		opened = n == 1
		return err
	})
	return opened, err
}

// CancelRequested implements Store.
func (s PGStore) CancelRequested(ctx context.Context, orderID, note string) (bool, error) {
	done := false
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		now, err := lockOrder(ctx, q, uid(orderID))
		if err != nil {
			return err
		}
		open, err := q.CancelRequestIsOpen(ctx, uid(orderID))
		if err != nil || !open || now.Status != "paid" {
			return err
		}
		if _, err := q.TransitionOrder(ctx, dbq.TransitionOrderParams{OrderID: uid(orderID), ToStatus: "cancelled", Note: ptr(note)}); err != nil {
			return fmt.Errorf("cancel order: %w", err)
		}
		if _, err := q.CloseCancelRequest(ctx, dbq.CloseCancelRequestParams{OrderID: uid(orderID), State: "accepted", DecidedBy: "store", Note: ""}); err != nil {
			return fmt.Errorf("close cancel request: %w", err)
		}
		done = true
		return nil
	})
	return done, err
}

// CloseCancelRequest implements Store.
func (s PGStore) CloseCancelRequest(ctx context.Context, orderID, state, actor, note string) (bool, error) {
	n, err := s.q().CloseCancelRequest(ctx, dbq.CloseCancelRequestParams{OrderID: uid(orderID), State: state, DecidedBy: actor, Note: note})
	if err != nil {
		return false, fmt.Errorf("close cancel request: %w", err)
	}
	return n == 1, nil
}

// DueCancelRequests implements Store.
func (s PGStore) DueCancelRequests(ctx context.Context, before time.Time) ([]DueCancel, error) {
	rows, err := s.q().DueCancelRequests(ctx, pgtype.Timestamptz{Time: before, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("read due cancel requests: %w", err)
	}
	out := make([]DueCancel, 0, len(rows))
	for _, r := range rows {
		out = append(out, DueCancel{OrderID: idOf(r.OrderID), Reason: r.Reason, Status: r.Status})
	}
	return out, nil
}

// ClaimRefund implements Store.
func (s PGStore) ClaimRefund(ctx context.Context, refundID string, before time.Time) (bool, error) {
	_, err := s.q().ClaimStuckRefund(ctx, dbq.ClaimStuckRefundParams{ID: uid(refundID), Before: pgtype.Timestamptz{Time: before, Valid: true}})
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("claim refund: %w", err)
	}
	return true, nil
}

// Payable implements Store.
func (s PGStore) Payable(ctx context.Context, providerOrderID string, amount int64) (bool, error) {
	r, err := s.q().PaymentPayable(ctx, providerOrderID)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, ErrNotFound
	}
	if err != nil {
		return false, fmt.Errorf("read payment: %w", err)
	}
	return r.Status != "captured" && r.OrderStatus == "pending_payment" && r.AmountPaise == amount && r.TotalPaise == amount, nil
}

// OpenOrders implements Store.
func (s PGStore) OpenOrders(ctx context.Context, customerID string) ([]OpenHold, error) {
	rows, err := s.q().OpenOrderHolds(ctx, uid(customerID))
	if err != nil {
		return nil, fmt.Errorf("read open checkouts: %w", err)
	}
	out := make([]OpenHold, len(rows))
	for i, r := range rows {
		out[i] = OpenHold{OrderID: idOf(r.ID), Until: r.HoldExpiresAt.Time}
	}
	return out, nil
}

// AddPayment implements Store.
func (s PGStore) AddPayment(ctx context.Context, orderID string, engine payments.Engine, providerOrderID string, amount int64) error {
	_, err := s.q().InsertPayment(ctx, dbq.InsertPaymentParams{OrderID: uid(orderID), Engine: engine.Name, Mode: engine.Mode,
		ProviderOrderID: providerOrderID, AmountPaise: amount})
	if err != nil {
		return fmt.Errorf("insert payment: %w", err)
	}
	return nil
}

// OpenPayment implements Store.
func (s PGStore) OpenPayment(ctx context.Context, orderID string) (OpenPayment, bool, error) {
	r, err := s.q().OpenPaymentForOrder(ctx, uid(orderID))
	if errors.Is(err, pgx.ErrNoRows) {
		return OpenPayment{}, false, nil
	}
	if err != nil {
		return OpenPayment{}, false, fmt.Errorf("open payment: %w", err)
	}
	return OpenPayment{ID: idOf(r.ID), ProviderOrderID: r.ProviderOrderID, Engine: r.Engine, Mode: r.Mode, Amount: r.AmountPaise}, true, nil
}

// PaymentOwner implements Store.
func (s PGStore) PaymentOwner(ctx context.Context, providerOrderID string) (string, string, error) {
	var owner, engine string
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		r, err := q.LockPaymentByProviderOrder(ctx, providerOrderID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("find payment: %w", err)
		}
		owner, engine = idOf(r.CustomerID), r.Engine
		return nil
	})
	return owner, engine, err
}

// MarkPaid is the paid step. The payment row is locked first, so the window's return and a webhook arriving
// together take turns, and the second one finds it captured. A payment that does not match its order's amount is
// never marked paid. When the pieces are gone (stock or batch), everything is rolled back and a second step
// records the money and cancels the order, so it can be refunded.
func (s PGStore) MarkPaid(ctx context.Context, c Capture) (PaidResult, error) {
	var res PaidResult
	var why string
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		p, err := q.LockPaymentByProviderOrder(ctx, c.ProviderOrderID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock payment: %w", err)
		}
		res = PaidResult{OrderID: idOf(p.OrderID), Number: p.Number, PaymentID: idOf(p.ID), Engine: p.Engine, Mode: p.Mode, Amount: p.AmountPaise}
		// One money step per order: a second payment, the unpaid sweep or a refund waits here, then reads the
		// order as the first left it.
		now, err := lockOrder(ctx, q, p.OrderID)
		if err != nil {
			return err
		}
		p.OrderStatus = now.Status
		if p.Status == "captured" {
			if deref(p.ProviderPaymentID) != c.ProviderPaymentID && p.Engine != payments.EngineSimulator {
				return errSecondPayment
			}
			res.Outcome = OutcomeAlready
			if p.OrderStatus == "cancelled" {
				// A repeat for money that is being refunded: the refund step finds its refund already made.
				res.Outcome, res.Why = OutcomeNeedsRefund, "The order was cancelled"
			}
			return nil
		}
		if c.AmountPaise == 0 && p.Engine == payments.EngineSimulator {
			c.AmountPaise = p.AmountPaise
		}
		// The payment must be of the kind the order was placed for: a real order is only ever paid with real
		// money, and only Razorpay with live keys is real.
		live := p.Engine == payments.EngineRazorpay && p.Mode == "live"
		if p.Engine != now.PayEngine || p.Mode != now.PayMode || now.IsTest == live {
			why = "The payment was not of the kind the order was placed with"
			return errUnfillable
		}
		if c.Currency != "INR" {
			why = "The payment was not in rupees"
			return errUnfillable
		}
		if c.AmountPaise != p.AmountPaise || p.AmountPaise != p.TotalPaise {
			why = "The amount paid did not match the order"
			return errUnfillable
		}
		if p.OrderStatus != "pending_payment" {
			why = "The order was no longer waiting for payment"
			return errUnfillable
		}
		// A code's other uses may have filled it since Pay: checked again under its lock (Phase 7).
		if err := recheckCode(ctx, q, p.OrderID); err != nil {
			if _, ok := IsCodeRefused(err); ok {
				why = "The code was used up"
				return errUnfillable
			}
			return err
		}
		if _, err := q.TransitionOrder(ctx, dbq.TransitionOrderParams{OrderID: p.OrderID, ToStatus: "paid"}); err != nil {
			if w, ok := unfillable[dbCode(err)]; ok {
				why = w
				return errUnfillable
			}
			return fmt.Errorf("mark order paid: %w", err)
		}
		// The receipt for the money (Rule 50), numbered in the same save; a test order takes none.
		if _, err := q.IssueVoucher(ctx, dbq.IssueVoucherParams{OrderID: p.OrderID, Kind: "receipt", AmountPaise: p.AmountPaise}); err != nil {
			return fmt.Errorf("number the receipt: %w", err)
		}
		lines, err := q.PaidStepLines(ctx, p.OrderID)
		if err != nil {
			return fmt.Errorf("read pre-order lines: %w", err)
		}
		for _, l := range lines {
			nos, err := q.ReserveBatchPieces(ctx, dbq.ReserveBatchPiecesParams{OrderID: p.OrderID, BatchID: l.BatchID,
				VariantID: l.VariantID, Quantity: l.Quantity})
			if err != nil {
				if w, ok := unfillable[dbCode(err)]; ok {
					why = w
					return errUnfillable
				}
				return fmt.Errorf("give piece numbers: %w", err)
			}
			if err := q.SetLinePieces(ctx, dbq.SetLinePiecesParams{PieceNos: nos, ID: l.ID}); err != nil {
				return fmt.Errorf("save piece numbers: %w", err)
			}
		}
		if err := q.MarkPaymentCaptured(ctx, dbq.MarkPaymentCapturedParams{ProviderPaymentID: &c.ProviderPaymentID,
			Method: ptr(c.Method), ID: p.ID}); err != nil {
			return fmt.Errorf("record payment: %w", err)
		}
		if err := q.LowerBoughtInBag(ctx, dbq.LowerBoughtInBagParams{CustomerID: p.CustomerID, OrderID: p.OrderID}); err != nil {
			return fmt.Errorf("lower the bag: %w", err)
		}
		if err := q.RemoveBoughtFromBag(ctx, dbq.RemoveBoughtFromBagParams{CustomerID: p.CustomerID, OrderID: p.OrderID}); err != nil {
			return fmt.Errorf("empty the bag: %w", err)
		}
		res.Outcome = OutcomePaid
		return nil
	})
	switch {
	case err == nil:
		return res, nil
	case errors.Is(err, errSecondPayment):
		return s.extraPayment(ctx, res, c)
	case errors.Is(err, errUnfillable):
		return s.cannotFill(ctx, c, why)
	}
	return PaidResult{}, err
}

var (
	errUnfillable    = errors.New("checkout: the order cannot be filled")
	errSecondPayment = errors.New("checkout: a second payment for a paid order")
)

// cannotFill records the money taken and cancels the order, so it can be refunded in full.
func (s PGStore) cannotFill(ctx context.Context, c Capture, why string) (PaidResult, error) {
	var res PaidResult
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		p, err := q.LockPaymentByProviderOrder(ctx, c.ProviderOrderID)
		if err != nil {
			return fmt.Errorf("lock payment: %w", err)
		}
		taken := p.AmountPaise
		if c.AmountPaise > 0 {
			taken = c.AmountPaise // refund exactly what was taken
		}
		res = PaidResult{Outcome: OutcomeNeedsRefund, OrderID: idOf(p.OrderID), Number: p.Number, PaymentID: idOf(p.ID),
			Engine: p.Engine, Mode: p.Mode, Amount: taken, Why: why}
		if taken != p.AmountPaise {
			if err := q.SetPaymentAmount(ctx, dbq.SetPaymentAmountParams{AmountPaise: taken, ID: p.ID}); err != nil {
				return fmt.Errorf("record the amount taken: %w", err)
			}
		}
		now, err := lockOrder(ctx, q, p.OrderID)
		if err != nil {
			return err
		}
		p.OrderStatus = now.Status
		if p.Status != "captured" {
			if err := q.MarkPaymentCaptured(ctx, dbq.MarkPaymentCapturedParams{ProviderPaymentID: &c.ProviderPaymentID,
				Method: ptr(c.Method), ID: p.ID}); err != nil {
				return fmt.Errorf("record payment: %w", err)
			}
		}
		if p.OrderStatus == "pending_payment" {
			if _, err := q.TransitionOrder(ctx, dbq.TransitionOrderParams{OrderID: p.OrderID, ToStatus: "cancelled", Note: &why}); err != nil {
				return fmt.Errorf("cancel order: %w", err)
			}
		}
		return nil
	})
	return res, err
}

// extraPayment is a second, different payment for an order another payment already paid (two tabs, two windows).
// The order is filled once; the extra money is not refunded automatically, so a person must refund it in Razorpay.
func (s PGStore) extraPayment(ctx context.Context, res PaidResult, c Capture) (PaidResult, error) {
	slog.ErrorContext(ctx, "A second payment arrived for an order already paid, refund it by hand in Razorpay",
		"order", res.Number, "payment", c.ProviderPaymentID, "amount_paise", c.AmountPaise)
	res.Outcome = OutcomeAlready
	return res, nil
}

// MarkFailed implements Store.
func (s PGStore) MarkFailed(ctx context.Context, providerOrderID, providerPaymentID, reason string) error {
	return s.inTx(ctx, func(q *dbq.Queries) error {
		p, err := q.LockPaymentByProviderOrder(ctx, providerOrderID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock payment: %w", err)
		}
		if len(reason) > 300 {
			reason = reason[:300]
		}
		return q.MarkPaymentFailed(ctx, dbq.MarkPaymentFailedParams{ProviderPaymentID: ptr(providerPaymentID), FailureReason: ptr(reason), ID: p.ID})
	})
}

// CapturedPayment implements Store.
func (s PGStore) CapturedPayment(ctx context.Context, orderID string) (Paid, bool, error) {
	r, err := s.q().CapturedPaymentForOrder(ctx, uid(orderID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Paid{}, false, nil
	}
	if err != nil {
		return Paid{}, false, fmt.Errorf("read payment: %w", err)
	}
	return Paid{PaymentID: idOf(r.ID), Engine: r.Engine, Mode: r.Mode, ProviderPaymentID: deref(r.ProviderPaymentID), Amount: r.AmountPaise}, true, nil
}

// OrderForRefund implements Store.
func (s PGStore) OrderForRefund(ctx context.Context, orderID string) (OrderRef, error) {
	r, err := s.q().OrderForRefund(ctx, uid(orderID))
	if errors.Is(err, pgx.ErrNoRows) {
		return OrderRef{}, ErrNotFound
	}
	if err != nil {
		return OrderRef{}, fmt.Errorf("read order: %w", err)
	}
	return OrderRef{ID: idOf(r.ID), Number: r.Number, Status: r.Status, Total: r.TotalPaise}, nil
}

// StartRefund implements Store.
func (s PGStore) StartRefund(ctx context.Context, orderID, paymentID string, amount int64, reason, actor string) (RefundRow, error) {
	var out RefundRow
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		id, err := q.InsertRefund(ctx, dbq.InsertRefundParams{OrderID: uid(orderID), PaymentID: uid(paymentID), AmountPaise: amount,
			Reason: reason, Actor: actor})
		if err == nil {
			had, err := q.OrderHadRefund(ctx, dbq.OrderHadRefundParams{OrderID: uid(orderID), RefundID: id})
			if err != nil {
				return fmt.Errorf("read earlier refunds: %w", err)
			}
			out = RefundRow{ID: idOf(id), Status: "pending", Created: true, First: !had}
			// The refund voucher (Rule 51) against the order's receipt, in the same save; none without a receipt. An
			// order refunded after it left us (returned) was invoiced at packing: its credit note, issued by Mission
			// Control, reduces that invoice, so it takes no refund voucher.
			o, err := q.OrderForRefund(ctx, uid(orderID))
			if err != nil {
				return fmt.Errorf("read order: %w", err)
			}
			if o.Status == "returned" {
				return nil
			}
			if _, err := q.IssueVoucher(ctx, dbq.IssueVoucherParams{OrderID: uid(orderID), Kind: "refund", AmountPaise: amount}); err != nil {
				return fmt.Errorf("number the refund voucher: %w", err)
			}
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("insert refund: %w", err)
		}
		live, err := q.LiveRefundForPayment(ctx, uid(paymentID))
		if err != nil {
			return fmt.Errorf("read refund: %w", err)
		}
		out = RefundRow{ID: idOf(live.ID), Status: live.Status, Provider: deref(live.ProviderRefundID)}
		return nil
	})
	return out, err
}

// SetRefund implements Store.
func (s PGStore) SetRefund(ctx context.Context, refundID, status, providerRefundID string) error {
	return s.q().SetRefund(ctx, dbq.SetRefundParams{Status: status, ProviderRefundID: ptr(providerRefundID), ID: uid(refundID)})
}

// SetRefundByProvider applies a refund webhook. A refund that is not ours (made by hand in Razorpay) matches no
// row and is ignored. It answers the orders of the refunds it found.
func (s PGStore) SetRefundByProvider(ctx context.Context, providerRefundID, providerPaymentID, status string) ([]string, error) {
	rows, err := s.q().SetRefundByProvider(ctx, dbq.SetRefundByProviderParams{Status: status, ProviderRefundID: &providerRefundID,
		ProviderPaymentID: &providerPaymentID})
	if err != nil {
		return nil, fmt.Errorf("record refund: %w", err)
	}
	orders := make([]string, 0, len(rows))
	for _, id := range rows {
		orders = append(orders, idOf(id))
	}
	return orders, nil
}

// StuckRefunds implements Store.
func (s PGStore) StuckRefunds(ctx context.Context, before time.Time) ([]Stuck, error) {
	rows, err := s.q().StuckRefunds(ctx, pgtype.Timestamptz{Time: before, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("read waiting refunds: %w", err)
	}
	out := make([]Stuck, 0, len(rows))
	for _, r := range rows {
		out = append(out, Stuck{ID: idOf(r.ID), OrderID: idOf(r.OrderID), Reason: r.Reason, Actor: r.Actor, Paid: Paid{
			PaymentID: idOf(r.PaymentID), Engine: r.Engine, Mode: r.Mode, ProviderPaymentID: r.ProviderPaymentID, Amount: r.AmountPaise}})
	}
	return out, nil
}

// EventSeen implements Store.
func (s PGStore) EventSeen(ctx context.Context, engine, eventID string) (bool, error) {
	n, err := s.q().PaymentEventSeen(ctx, dbq.PaymentEventSeenParams{Engine: engine, EventID: eventID})
	if err != nil {
		return false, fmt.Errorf("read payment event: %w", err)
	}
	return n > 0, nil
}

// RecordEvent implements Store.
func (s PGStore) RecordEvent(ctx context.Context, engine, eventID, kind string) error {
	_, err := s.q().RecordPaymentEvent(ctx, dbq.RecordPaymentEventParams{Engine: engine, EventID: eventID, Kind: kind})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	return err
}

// StaleOrders implements Store.
func (s PGStore) StaleOrders(ctx context.Context, before time.Time) ([]string, error) {
	ids, err := s.q().StaleOrders(ctx, pgtype.Timestamptz{Time: before, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("read unpaid orders: %w", err)
	}
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, idOf(id))
	}
	return out, nil
}
