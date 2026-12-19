package checkout

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// The order page as its owner, Track your order and the order emails read it: the order, its pieces, the parcel,
// Help with this order and Return or exchange.

// Order implements Records.
func (s PGStore) Order(ctx context.Context, number, customerID, email string) (OrderPage, error) {
	o, err := s.q().OrderForShopper(ctx, dbq.OrderForShopperParams{Number: number, CustomerID: nuid(customerID), Email: ptr(email)})
	if errors.Is(err, pgx.ErrNoRows) {
		return OrderPage{}, ErrNotFound
	}
	if err != nil {
		return OrderPage{}, fmt.Errorf("read order: %w", err)
	}
	rows, err := s.q().OrderLinesForShopper(ctx, o.ID)
	if err != nil {
		return OrderPage{}, fmt.Errorf("read order lines: %w", err)
	}
	page := OrderPage{
		OrderLine: OrderLine{Number: o.Number, Status: o.Status, Total: o.TotalPaise, Test: o.IsTest, PlacedAt: o.PlacedAt.Time,
			Refund: o.Refund, Tracking: o.Awb, ShippedAt: timeOrNil(o.ShippedAt), DeliveredAt: timeOrNil(o.DeliveredAt), CancelledAt: timeOrNil(o.CancelledAt),
			Invoice: o.InvoiceNumber, CanCancel: canCancel(o.Status, o.Refund, o.CancelRequestedAt.Valid) && o.ExchangeOf == "",
			CancelRequestedAt: timeOrNil(o.CancelRequestedAt), Code: o.Code, Discount: o.DiscountPaise, ExchangeOf: o.ExchangeOf},
		Subtotal: o.SubtotalPaise, Delivery: o.ShippingPaise, PayMethod: o.PayMethod, Gift: o.Gift, GiftNote: o.GiftNote,
		Address: &ShipTo{Name: o.ShipName, Line1: o.ShipLine1, Line2: o.ShipLine2, Landmark: o.ShipLandmark,
			City: o.ShipCity, State: states[o.ShipStateCode], Pincode: o.ShipPincode, StateCode: o.ShipStateCode},
	}
	if o.ReceiptNumber != "" {
		page.Receipt = &Voucher{Number: o.ReceiptNumber, On: o.ReceiptOn.Time, Amount: o.ReceiptPaise}
	}
	if o.RefundVoucherNumber != "" {
		page.RefundVoucher = &Voucher{Number: o.RefundVoucherNumber, On: o.RefundVoucherOn.Time, Amount: o.RefundVoucherPaise}
	}
	for _, r := range rows {
		l := OrderPiece{Name: r.ProductName, Size: r.Size, Colour: r.Colour, Quantity: int(r.Quantity),
			Price: r.UnitPricePaise, Total: r.LineTotalPaise, Discount: r.DiscountPaise, Preorder: r.Preorder, BatchNo: int(r.BatchNumber),
			Pieces: make([]int, 0, len(r.PieceNos)), Promise: DefaultWindow.Promise(), VariantID: idOf(r.VariantID), Slug: r.Slug,
			Buyable: r.Buyable, Image: s.cardImage(r.ImageAlt, r.ImageWidth, r.ImageHeight, r.ImageVariants)}
		for _, n := range r.PieceNos {
			l.Pieces = append(l.Pieces, int(n))
		}
		if r.Preorder || r.DispatchBy.Valid {
			l.Promise = linePromise(l.BatchNo, r.DispatchBy) // a Ready to ship line keeps the day promised when paid
		}
		if !stillToLeave(o.Status) {
			l.Promise = "" // it left us (on its way, delivered, came back) or was cancelled: the promise is history
		}
		page.Lines = append(page.Lines, l)
		page.Pieces += l.Quantity
	}
	if page.Parcel, err = s.parcel(ctx, o.ID); err != nil {
		return OrderPage{}, err
	}
	if page.Parcel != nil {
		page.ExpectedBy = page.Parcel.ExpectedBy
	}
	if page.Tickets, err = s.tickets(ctx, idOf(o.ID)); err != nil {
		return OrderPage{}, err
	}
	if err := s.returns(ctx, o.ID, &page, time.Now()); err != nil {
		return OrderPage{}, err
	}
	if customerID != "" { // a guest's Track your order never shows reviews (hidePrivate), so they are not read
		if err := s.reviewsOf(ctx, idOf(o.ID), &page); err != nil {
			return OrderPage{}, err
		}
	}
	return page, nil
}

// hidePrivate leaves out what only the order's owner is shown, for Track your order and its emailed link.
func (o *OrderPage) hidePrivate() {
	o.Address, o.Invoice, o.Receipt, o.RefundVoucher, o.CanCancel, o.Tickets, o.PayMethod = nil, "", nil, nil, false, nil, ""
	o.Returns, o.CanReturn, o.ReturnUntil, o.ReturnsClosed, o.GiftNote = nil, false, nil, false, ""
	for i := range o.Lines {
		o.Lines[i].InReturn, o.Lines[i].Sizes, o.Lines[i].CanReview, o.Lines[i].Review = false, nil, false, nil
	}
	if o.Gift { // a gift's tracking link may be passed on, so it says no prices (U7)
		o.Total, o.Subtotal, o.Delivery, o.Discount, o.Code = 0, 0, 0, 0, ""
		for i := range o.Lines {
			o.Lines[i].Price, o.Lines[i].Total, o.Lines[i].Discount = 0, 0, 0
		}
	}
}
