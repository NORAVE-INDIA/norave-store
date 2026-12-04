package checkout

import (
	"context"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
)

// Order emails (S9a-2): sent once, after the step that earns them, through the same sender as sign in codes. An email
// that cannot go is logged and never undoes the payment or the refund.

// Kinds of order email.
const (
	MailPaid      = "paid"      // Order confirmed
	MailUnfilled  = "unfilled"  // money taken for pieces that were gone, refunded in full
	MailCancelled = "cancelled" // cancelled by us and refunded in full
	MailShipped   = "shipped"   // on its way, with the tracking number and link (S10a1-1)
	MailDelivered = "delivered" // delivered on a day
	MailTracking  = "tracking"  // the tracking number was corrected while on its way
	MailAddress   = "address"   // the delivery address was changed before packing (13b-2b)
	MailNewDate   = "new_date"  // the batch runs late, so the order leaves later (13b-2c)
	MailCameBack  = "came_back" // the parcel came back to us, refunded in full (13b-3d)
	MailLost      = "lost"      // the courier lost the parcel, refunded in full (13b-3d)
	// MailCancelRequested tells the shopper we have their request to cancel (S10a1-2).
	MailCancelRequested = "cancel_requested"
	// MailKept tells the shopper their order goes ahead after all: they or the team withdrew the request.
	MailKept = "kept"
)

// MailKindOf is the order email Mission Control's notice asks for ("order.shipped" sends MailShipped), or "".
func MailKindOf(event string) string {
	switch event {
	case "order.shipped":
		return MailShipped
	case "order.delivered":
		return MailDelivered
	case "order.tracking":
		return MailTracking
	case "order.address":
		return MailAddress
	case "order.new_date":
		return MailNewDate
	}
	return ""
}

// Letter is one email to one shopper. Invoice is attached when set (the On its way email, 13c-3).
type Letter struct {
	To, Subject, Text, HTML string
	Invoice                 *InvoiceFile
}

// OrderMail writes and sends the order emails. Send is nil when no sender is set up.
type OrderMail struct {
	Store PGStore
	Send  func(ctx context.Context, l Letter) error
	// StoreURL is the store's own address, for the link to the order.
	StoreURL string
	// Off says whether a send failed only because email is not set up (account.ErrMailOff).
	Off func(error) bool
}

// emailStatus is how one order email went, as Mission Control shows it on the order.
func emailStatus(err error, off func(error) bool) string {
	switch {
	case err == nil:
		return "sent"
	case off != nil && off(err):
		return "not_set_up"
	}
	return "failed"
}

// record writes how an order email went. A record that cannot be written is logged and never undoes anything.
func (m OrderMail) record(ctx context.Context, orderID, kind, status string) {
	if err := m.Store.q().InsertOrderEmail(ctx, dbq.InsertOrderEmailParams{OrderID: uid(orderID), Kind: kind, Status: status}); err != nil {
		slog.WarnContext(ctx, "Could not write down an order email", "kind", kind, "status", status, "error", err)
	}
}

// Notify sends one order email in the background, so the shopper's page never waits for the mail.
func (m OrderMail) Notify(ctx context.Context, orderID, kind string) {
	ctx = context.WithoutCancel(ctx)
	if m.Send == nil {
		logging.Go(ctx, "order email record", func() { m.record(ctx, orderID, kind, "not_set_up") })
		return
	}
	// shortcut: the row is written after the send, so a server stopped in between leaves an email sent with no
	// row; write an "attempted" row first if that is ever seen.
	logging.Go(ctx, "order email", func() { m.try(ctx, orderID, kind) })
}

// try sends one order email and writes down how it went.
func (m OrderMail) try(ctx context.Context, orderID, kind string) {
	err := m.send(ctx, orderID, kind)
	if err != nil {
		slog.WarnContext(ctx, "Order email not sent", "kind", kind, "error", err)
	}
	m.record(ctx, orderID, kind, emailStatus(err, m.Off))
}

// Resend sends again the dispatch emails that failed, from the hourly clean up, and answers how many it tried. Each
// email gets at most 3 tries an hour apart (FailedOrderEmails), so an email service that stays down is never hit in a
// loop; after that the order shows "could not be sent" in Mission Control for a person to follow up.
func (m OrderMail) Resend(ctx context.Context, now time.Time) (int, error) {
	if m.Send == nil {
		return 0, nil
	}
	rows, err := m.Store.q().FailedOrderEmails(ctx, pgtype.Timestamptz{Time: now.Add(-50 * time.Minute), Valid: true})
	if err != nil {
		return 0, fmt.Errorf("read failed order emails: %w", err)
	}
	for _, r := range rows {
		m.try(ctx, r.OrderID, r.Kind)
	}
	return len(rows), nil
}

func (m OrderMail) send(ctx context.Context, orderID, kind string) error {
	head, err := m.Store.q().OrderMailHead(ctx, uid(orderID))
	if err != nil {
		return fmt.Errorf("read order for email: %w", err)
	}
	o, err := m.Store.Order(ctx, head.Number, "", head.Email)
	if err != nil {
		return fmt.Errorf("read order for email: %w", err)
	}
	// The words Mission Control published; the defaults when the site cannot be read, so an email is never held up.
	var site []byte
	if row, err := m.Store.q().GetPublishedSite(ctx); err == nil {
		site = row.Payload
	} else if !errors.Is(err, pgx.ErrNoRows) {
		slog.WarnContext(ctx, "Order email wording could not be read, using the default", "kind", kind, "error", err)
	}
	if kind == MailShipped || kind == MailTracking {
		// The button opens the parcel on NORAVÉ's own page without signing in; without a key, the order page.
		if key, err := m.Store.TrackKey(ctx, orderID); err == nil {
			o.TrackKey = key
		} else {
			slog.WarnContext(ctx, "The tracking link could not be made, the email links to the order page", "order", o.Number, "error", err)
		}
	}
	if kind == MailTicketOpened || kind == MailTicketReply || kind == MailTicketClosed {
		if o.TicketMail, err = m.Store.ticketForMail(ctx, orderID, kind); err != nil {
			return err
		}
	}
	w := publishedWords(site, kind)
	if (kind == MailPaid && o.Receipt != nil) || (kind == MailCancelled && o.RefundVoucher != nil) {
		w.Seller = m.seller(ctx, o.Number)
	}
	l := letterFrom(ctx, head.Email, o, kind, m.StoreURL, w)
	if kind == MailShipped {
		l.Invoice = m.invoice(ctx, orderID, o.Number)
	}
	if err := m.Send(ctx, l); err != nil {
		return err
	}
	slog.InfoContext(ctx, "Order email sent", "order", o.Number, "kind", kind)
	return nil
}

// seller is who the voucher names, or nil. Seller details that cannot be read never hold the email up: it goes with
// the voucher's number, and the block is left out.
func (m OrderMail) seller(ctx context.Context, number string) *Seller {
	r, err := m.Store.q().SellerForMail(ctx)
	if err != nil {
		slog.WarnContext(ctx, "Seller details could not be read, the voucher block is left out of the email", "order", number, "error", err)
		return nil
	}
	addr := strings.Join(nonEmpty(deref(r.AddressLine1), deref(r.AddressLine2), strings.TrimSpace(deref(r.City)+" "+deref(r.Pincode))), ", ")
	return &Seller{LegalName: deref(r.LegalName), TradeName: deref(r.TradeName), GSTIN: deref(r.Gstin), StateCode: deref(r.StateCode),
		Address: addr, Signatory: deref(r.SignatoryName), SignatoryTitle: deref(r.SignatoryTitle)}
}

// invoice is the order's tax invoice to attach, or nil. An invoice that cannot be read never holds the email up:
// the shopper can still download it from the order page.
func (m OrderMail) invoice(ctx context.Context, orderID, number string) *InvoiceFile {
	r, err := m.Store.q().OrderInvoiceCopy(ctx, uid(orderID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		slog.WarnContext(ctx, "The invoice could not be read, the email goes without it", "order", number, "error", err)
		return nil
	}
	return &InvoiceFile{Number: deref(r.Number), PDF: r.Pdf}
}

// orderDetails are the details an order email can fill in, per kind; Mission Control offers the same ones.
func orderDetails(o OrderPage, kind string) map[string]string {
	vals := map[string]string{"order_number": o.Number, "customer_name": ""}
	if o.Address != nil {
		vals["customer_name"] = o.Address.Name
	}
	switch kind {
	case MailShipped, MailTracking:
		// The courier's name is never told to the shopper (owner, 2 Dec 2026): it reads as a third party, not the house.
		// Older words that still name {courier} fail to fill, so the default words are used instead.
		vals["tracking"] = o.Tracking
	case MailDelivered:
		// The email goes out as the order is marked delivered, so today stands in if the day were ever missing.
		day := time.Now()
		if o.DeliveredAt != nil {
			day = *o.DeliveredAt
		}
		vals["delivered_on"] = day.In(ist).Format("2 Jan 2006")
	case MailAddress:
		vals["address"] = addressText(o.Address)
	case MailTicketOpened, MailTicketReply, MailTicketClosed:
		if t := o.TicketMail; t != nil {
			vals["ticket_number"], vals["reply"], vals["outcome"] = t.Number, t.Reply, t.Outcome
		}
	}
	return vals
}

// letterFrom is the email for one order, set like the house's invoice: the lockup, a serif title, the order's facts
// and pieces in a quiet table, the total, one action and a closing line. Email cannot use the store's theme tokens,
// so its colours are the brand's own (ink #000000, with greys dark enough to read). Gelasio and Inter load where the
// mail app allows web fonts (Apple Mail); elsewhere (Gmail, Outlook) Georgia and Helvetica stand in.
// The words come from Mission Control (w); when they name a detail this email does not have, the default is used.
func letterFrom(ctx context.Context, to string, o OrderPage, kind, storeURL string, w emailWords) Letter {
	vals := orderDetails(o, kind)
	words, ok := w.fill(vals)
	if !ok {
		slog.WarnContext(ctx, "Order email wording names a detail this email does not have, using the default", "kind", kind)
		words, _ = defaultWordsOf(kind).fill(vals)
	}
	brand, tagline := nonEmpty(w.Brand, "NORAVÉ")[0], w.Tagline
	// Every link a shopper gets leads to NORAVÉ's own order page, never a courier's site (owner, 2 Dec 2026;
	// TRACKING-PAGE-PLAN.md). The page shows where the parcel is.
	link := strings.TrimRight(storeURL, "/") + "/orders/" + o.Number
	button := "See your order"
	if kind == MailShipped || kind == MailTracking {
		button = "Track your order"
		if o.TrackKey != "" {
			link = strings.TrimRight(storeURL, "/") + "/track/" + o.Number + "?k=" + o.TrackKey
		}
	}
	subject := words.Subject

	// The order's facts, as on the invoice: a label and its value.
	facts := [][2]string{{"Order", o.Number}, {"Placed", o.PlacedAt.In(ist).Format("2 Jan 2006")}}
	if (kind == MailShipped || kind == MailTracking) && o.Tracking != "" {
		facts = append(facts, [2]string{"Tracking number", o.Tracking})
	}
	if kind == MailShipped && o.Invoice != "" {
		facts = append(facts, [2]string{"Invoice attached", o.Invoice})
	}
	voucherTitle, voucher := voucherRows(o, kind, w.Seller)
	// The voucher's number sits in the facts only when its block below cannot be shown, so it is never said twice.
	if voucher == nil && kind == MailPaid && o.Receipt != nil {
		facts = append(facts, [2]string{"Receipt", o.Receipt.Number})
	}
	if voucher == nil && kind == MailCancelled && o.RefundVoucher != nil {
		facts = append(facts, [2]string{"Refund voucher", o.RefundVoucher.Number})
	}

	type piece struct{ name, details, total string }
	pieces := make([]piece, 0, len(o.Lines))
	plain := make([]string, 0, len(o.Lines))
	for _, l := range o.Lines {
		about := nonEmpty(l.Size, l.Colour)
		if l.Quantity > 1 {
			about = append(about, fmt.Sprintf("%d pieces", l.Quantity))
		}
		details := []string{strings.Join(about, " · ")}
		if l.Preorder && len(l.Pieces) > 0 {
			nums := make([]string, 0, len(l.Pieces))
			for _, n := range l.Pieces {
				nums = append(nums, twoDigits(n))
			}
			p := "Piece " + strings.Join(nums, ", ")
			if len(nums) > 1 {
				p = "Pieces " + strings.Join(nums, ", ")
			}
			if l.BatchNo > 0 {
				p += " of Batch " + twoDigits(l.BatchNo)
			}
			details = append(details, p)
		}
		joined := strings.Join(nonEmpty(append(details, l.Promise)...), "\n")
		pieces = append(pieces, piece{l.Name, joined, rupees(l.Total)})
		plain = append(plain, strings.Join(nonEmpty(l.Name, joined, rupees(l.Total)), "\n"))
	}
	delivery := "Complimentary"
	if o.Delivery > 0 {
		delivery = rupees(o.Delivery)
	}
	// The sums under the pieces; a redeem code's saving sits between the subtotal and delivery, so they add up.
	sums := [][2]string{{"Subtotal", rupees(o.Subtotal)}}
	if o.Discount > 0 {
		label := "Saving"
		if o.Code != "" {
			label = "Code " + o.Code
		}
		sums = append(sums, [2]string{label, "\u2212" + rupees(o.Discount)})
	}
	sums = append(sums, [2]string{"Delivery", delivery})
	var sumText strings.Builder
	for _, t := range sums {
		sumText.WriteString(t[0] + " " + t[1] + "\n")
	}

	var factText strings.Builder
	for _, f := range facts {
		factText.WriteString(f[0] + ": " + f[1] + "\n")
	}
	text := "◆\n" + brand + "\n\n" + strings.TrimSpace(words.Title+"\n\n"+words.Body) + "\n\n" + factText.String() + "\n" +
		strings.Join(plain, "\n\n") + "\n\n" + sumText.String() + "Total paid " + rupees(o.Total) +
		"\n\n" + button + ": " + link + "\n\n◆\nThank you for choosing " + brand + ".\n" + tagline + "\n"
	if voucher != nil {
		text += "\n" + strings.ToUpper(voucherTitle) + "\n"
		for _, r := range voucher {
			text += r[0] + ": " + r[1] + "\n"
		}
	}

	const (
		serif = `font-family:Gelasio,Georgia,'Times New Roman',serif;`
		sans  = `font-family:Inter,'Helvetica Neue',Helvetica,Arial,sans-serif;`
		ink   = `color:#000000;`
		grey  = `color:#5f5f5f;` // the brand grey made dark enough to read on white
		label = sans + `font-size:10px;line-height:1.4;letter-spacing:0.28em;text-transform:uppercase;color:#6b6b6b;`
		rule  = `border-top:1px solid #e6e3dd;`
	)
	esc := html.EscapeString
	var b strings.Builder
	b.WriteString(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
		`<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>` + esc(subject) + `</title>` +
		`<link href="https://fonts.googleapis.com/css2?family=Gelasio:ital,wght@0,400;0,500;1,400&amp;family=Inter:wght@400;500&amp;display=swap" rel="stylesheet">` +
		`<style>@media (max-width:620px){.nv-card{padding:40px 22px 36px !important}.nv-title{font-size:26px !important}.nv-mark{font-size:20px !important}}</style>` +
		`</head><body style="margin:0;padding:0;background:#f4f2ee">`)
	// The first words a mail app shows beside the subject.
	b.WriteString(`<div style="display:none;max-height:0;overflow:hidden;opacity:0">` + esc(words.Title) + `</div>`)
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee"><tr><td align="center" style="padding:32px 12px">`)
	b.WriteString(`<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e6e3dd">`)
	b.WriteString(`<tr><td class="nv-card" style="padding:56px 56px 48px">`)

	// The lockup: the diamond, the wordmark and ESTD 2026, then a rule in ink.
	b.WriteString(`<p style="margin:0 0 16px;text-align:center;font-size:13px;line-height:1;` + ink + `">&#9670;</p>`)
	b.WriteString(`<p class="nv-mark" style="margin:0;padding-left:0.5em;text-align:center;` + serif + `font-size:24px;line-height:1.2;letter-spacing:0.5em;text-transform:uppercase;` + ink + `">` + esc(brand) + `</p>`)
	b.WriteString(`<p style="margin:10px 0 40px;padding-left:0.45em;text-align:center;` + sans + `font-size:9px;letter-spacing:0.45em;color:#6b6b6b">ESTD 2026</p>`)
	b.WriteString(`<div style="border-top:1px solid #000000;margin:0 0 44px;font-size:0;line-height:0">&nbsp;</div>`)

	if words.TitleHTML != "" {
		// A div that reads as a heading, not an h1: some web mail pages restyle every h1 in a message with their own
		// font (a temporary mail site showed it in a typewriter face), and an inline style cannot win against that.
		b.WriteString(`<div class="nv-title" role="heading" aria-level="1" style="margin:0 0 18px;text-align:center;` + serif + `font-size:32px;line-height:1.2;font-weight:400;` + ink + `">` + words.TitleHTML + `</div>`)
	}
	b.WriteString(`<div style="margin:0 auto 44px;max-width:440px;text-align:center;` + sans + `font-size:15px;line-height:1.75;` + grey + `">` + words.BodyHTML + `</div>`)

	// The facts.
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 40px">`)
	for _, f := range facts {
		// Numbers and codes go in the sans, whose figures stand level; the serif's old style figures make a code
		// like RCT-26-27-00001 rise and fall. The day reads as words, so it keeps the serif.
		face := sans + `font-size:14px;letter-spacing:0.03em;`
		if f[0] == "Placed" {
			face = serif + `font-size:15px;`
		}
		b.WriteString(`<tr><td style="padding:13px 0;` + rule + label + `">` + esc(f[0]) + `</td>` +
			`<td align="right" style="padding:13px 0;` + rule + face + ink + `">` + esc(f[1]) + `</td></tr>`)
	}
	b.WriteString(`<tr><td colspan="2" style="` + rule + `font-size:0;line-height:0">&nbsp;</td></tr></table>`)

	// The pieces, then the totals.
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">`)
	b.WriteString(`<tr><td style="padding:0 0 12px;border-bottom:1px solid #000000;` + label + `">Item</td>` +
		`<td align="right" style="padding:0 0 12px;border-bottom:1px solid #000000;` + label + `">Amount</td></tr>`)
	for i, p := range pieces {
		line := rule
		if i == 0 {
			line = ""
		}
		b.WriteString(`<tr><td valign="top" style="padding:20px 16px 20px 0;` + line + `">` +
			`<div style="` + serif + `font-size:18px;line-height:1.35;` + ink + `">` + esc(p.name) + `</div>`)
		for _, d := range strings.Split(p.details, "\n") {
			b.WriteString(`<div style="margin-top:4px;` + sans + `font-size:13px;line-height:1.55;` + grey + `">` + esc(d) + `</div>`)
		}
		b.WriteString(`</td><td valign="top" align="right" style="padding:21px 0 20px;white-space:nowrap;` + line + serif + `font-size:16px;` + ink + `">` + esc(p.total) + `</td></tr>`)
	}
	for i, t := range sums {
		top := `padding:6px 0 0;`
		if i == 0 {
			top = `padding:14px 0 0;` + rule
		}
		b.WriteString(`<tr><td style="` + top + sans + `font-size:14px;` + grey + `">` + esc(t[0]) + `</td>` +
			`<td align="right" style="` + top + sans + `font-size:14px;` + grey + `">` + esc(t[1]) + `</td></tr>`)
	}
	b.WriteString(`<tr><td style="padding:22px 0 0;` + label + `">Total paid</td>` +
		`<td align="right" style="padding:16px 0 0;` + serif + `font-size:28px;line-height:1.1;` + ink + `">` + esc(rupees(o.Total)) + `</td></tr></table>`)

	// One action.
	b.WriteString(`<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:48px auto 52px"><tr>` +
		`<td style="background:#000000"><a href="` + esc(link) + `" style="display:inline-block;padding:17px 40px;` + sans +
		`font-size:11px;line-height:1;letter-spacing:0.28em;text-transform:uppercase;color:#ffffff;text-decoration:none">` + esc(button) + `</a></td></tr></table>`)

	// The closing, as on the invoice.
	b.WriteString(`<p style="margin:0 0 14px;text-align:center;font-size:10px;line-height:1;` + ink + `">&#9670;</p>`)
	b.WriteString(`<p style="margin:0;text-align:center;` + serif + `font-size:17px;line-height:1.5;font-style:italic;` + ink + `">Thank you for choosing ` + esc(brand) + `.</p>`)
	if tagline != "" {
		b.WriteString(`<p style="margin:12px 0 0;padding-left:0.28em;text-align:center;` + label + `">` + esc(tagline) + `</p>`)
	}
	// The GST voucher for the money (Rules 50 and 51), set as a quiet paper under the closing.
	if voucher != nil {
		b.WriteString(`<div style="border-top:1px solid #e6e3dd;margin:44px 0 28px;font-size:0;line-height:0">&nbsp;</div>`)
		b.WriteString(`<p style="margin:0 0 18px;padding-left:0.28em;text-align:center;` + label + `">` + esc(voucherTitle) + `</p>`)
		b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">`)
		for _, r := range voucher {
			b.WriteString(`<tr><td valign="top" style="padding:7px 16px 7px 0;width:38%;` + sans + `font-size:12px;line-height:1.5;color:#6b6b6b">` + esc(r[0]) + `</td>` +
				`<td valign="top" style="padding:7px 0;` + sans + `font-size:12px;line-height:1.5;` + ink + `">` + esc(r[1]) + `</td></tr>`)
		}
		b.WriteString(`</table>`)
	}
	b.WriteString(`</td></tr></table></td></tr></table></body></html>`)
	return Letter{To: to, Subject: subject, Text: text, HTML: b.String()}
}

// voucherRows is the receipt voucher on Order confirmed, or the refund voucher on the cancelled email, with what CGST
// Rules 50 and 51 ask a voucher to carry. Nil when the order has none (a test order) or Seller details could not be
// read; the voucher's number still shows in the facts then.
func voucherRows(o OrderPage, kind string, s *Seller) (string, [][2]string) {
	v, title, amount, who := o.Receipt, "Receipt voucher", "Amount received", "Received from"
	switch kind {
	case MailPaid:
	case MailCancelled:
		v, title, amount, who = o.RefundVoucher, "Refund voucher", "Amount refunded", "Refunded to"
	default:
		return "", nil
	}
	if v == nil || s == nil {
		return "", nil
	}
	names := make([]string, 0, len(o.Lines))
	for _, l := range o.Lines {
		names = append(names, l.Name)
	}
	buyer, place := "", ""
	if o.Address != nil {
		buyer = o.Address.Name
		if o.Address.StateCode != "" {
			place = o.Address.State + " (" + o.Address.StateCode + ")"
		}
	}
	rows := [][2]string{{title + " number", v.Number}, {"Date", v.On.Format("2 Jan 2006")}, {who, buyer}, {amount, rupees(v.Amount)}}
	if kind == MailCancelled && o.Receipt != nil {
		rows = append(rows, [2]string{"Against receipt", o.Receipt.Number + " of " + o.Receipt.On.Format("2 Jan 2006")})
	}
	rows = append(rows,
		[2]string{"For", "Order " + o.Number + ": " + strings.Join(names, ", ")},
		[2]string{"GST", "Nil. Money paid for goods before they leave us carries no GST; it is charged on the tax invoice when your order is packed."},
		[2]string{"Place of supply", place},
		[2]string{"Supplier", strings.Join(nonEmpty(s.LegalName, tradeAs(s)), ", ")},
		[2]string{"GSTIN", s.GSTIN},
		[2]string{"Address", s.Address},
		[2]string{"Authorised signatory", strings.Join(nonEmpty(s.Signatory, s.SignatoryTitle), ", ")},
	)
	out := make([][2]string, 0, len(rows))
	for _, r := range rows {
		if strings.TrimSpace(r[1]) != "" {
			out = append(out, r)
		}
	}
	return title, out
}

// tradeAs is "trading as" the trade name, when it differs from the legal name.
func tradeAs(s *Seller) string {
	if s.TradeName == "" || strings.EqualFold(s.TradeName, s.LegalName) {
		return ""
	}
	return "trading as " + s.TradeName
}

// addressText is the order's delivery address on one line, for an email.
func addressText(a *ShipTo) string {
	if a == nil {
		return "the address on your order"
	}
	return strings.Join(nonEmpty(a.Name, a.Line1, a.Line2, a.Landmark, a.City, strings.TrimSpace(a.State+" "+a.Pincode)), ", ")
}

func nonEmpty(s ...string) []string {
	out := s[:0:0]
	for _, v := range s {
		if v != "" {
			out = append(out, v)
		}
	}
	return out
}

// rupees is paise as the shopper reads it, for example 249900 as ₹2,499.
func rupees(paise int64) string {
	r, p := paise/100, paise%100
	s := itoa(int(r))
	if len(s) > 3 {
		head, tail := s[:len(s)-3], s[len(s)-3:]
		var parts []string
		for len(head) > 2 {
			parts = append([]string{head[len(head)-2:]}, parts...)
			head = head[:len(head)-2]
		}
		if head != "" {
			parts = append([]string{head}, parts...)
		}
		s = strings.Join(parts, ",") + "," + tail
	}
	if p != 0 {
		return fmt.Sprintf("₹%s.%02d", s, p)
	}
	return "₹" + s
}
