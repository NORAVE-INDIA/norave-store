package checkout

import (
	"context"
	"fmt"
	"html"
	"log/slog"
	"strings"
	"time"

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
	MailShipped   = "shipped"   // on its way, with the courier and the tracking link (S10a1-1)
	MailDelivered = "delivered" // delivered on a day
	MailTracking  = "tracking"  // the tracking number was corrected while on its way
	MailAddress   = "address"   // the delivery address was changed before packing (13b-2b)
	MailNewDate   = "new_date"  // the batch runs late, so the order leaves later (13b-2c)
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

// Letter is one email to one shopper.
type Letter struct{ To, Subject, Text, HTML string }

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
	l := orderLetter(head.Email, o, kind, m.StoreURL)
	if err := m.Send(ctx, l); err != nil {
		return err
	}
	slog.InfoContext(ctx, "Order email sent", "order", o.Number, "kind", kind)
	return nil
}

// orderLetter is the email for one order: quiet and brief, in the house's black and white, like the sign in code.
// Email cannot use the store's theme tokens, so its colours are the brand's own: ink #000000 and subtext grey #7a7a7a.
func orderLetter(to string, o OrderPage, kind, storeURL string) Letter {
	var subject, title, lead string
	link := strings.TrimRight(storeURL, "/") + "/orders/" + o.Number
	button := "See your order"
	parcel := strings.Join(nonEmpty(o.Courier, "tracking number "+o.Tracking), ", ")
	switch kind {
	case MailShipped:
		subject, title = "Your order "+o.Number+" is on its way", "On its way."
		lead = "Your order has left us and is with " + parcel + ". It is usually with you in a few days."
		if o.TrackURL != "" {
			link, button = o.TrackURL, "Track your parcel"
		}
	case MailTracking:
		subject, title = "New tracking number for order "+o.Number, "A new tracking number."
		lead = "The tracking number of your parcel has changed. It is with " + parcel + "."
		if o.TrackURL != "" {
			link, button = o.TrackURL, "Track your parcel"
		}
	case MailAddress:
		subject, title = "New delivery address for order "+o.Number, "Your new address."
		lead = "Your order will now be delivered to " + addressText(o.Address) + "."
	case MailNewDate:
		subject, title = "A new dispatch date for order "+o.Number, "A new date."
		lead = "The batch your piece is made in is running late, and we are sorry for the wait. Each piece below shows the day it now leaves us. " +
			"If you would rather not wait, reply to this email and we will cancel your order and refund you in full."
	case MailDelivered:
		subject, title = "Your order "+o.Number+" is delivered", "Delivered."
		lead = "Your order arrived"
		if o.DeliveredAt != nil {
			lead += " on " + o.DeliveredAt.In(ist).Format("2 Jan 2006")
		}
		lead += ". We hope it becomes a favourite. If anything is not right, reply to this email and we will help."
	case MailUnfilled:
		subject, title = "Your order "+o.Number+" could not be filled", "We are sorry."
		lead = "The last pieces were taken by someone else while you paid, so we could not fill this order. We are sending your money back in full to the way you paid. Banks usually show it within 5 to 7 working days."
	case MailCancelled:
		subject, title = "Your order "+o.Number+" is cancelled", "Your order is cancelled."
		lead = "We have cancelled this order and are sending your money back in full to the way you paid. Banks usually show it within 5 to 7 working days."
	default:
		subject, title = "Order "+o.Number+" confirmed", "Thank you."
		lead = "Your order is confirmed. We email you again when it leaves us, with the courier and the tracking number."
	}
	lines := make([]string, 0, len(o.Lines))
	for _, l := range o.Lines {
		about := strings.Join(nonEmpty(l.Size, l.Colour), ", ")
		if l.Quantity > 1 {
			about = strings.Join(nonEmpty(about, fmt.Sprintf("%d pieces", l.Quantity)), ", ")
		}
		piece := ""
		if l.Preorder && len(l.Pieces) > 0 {
			nums := make([]string, 0, len(l.Pieces))
			for _, n := range l.Pieces {
				nums = append(nums, twoDigits(n))
			}
			piece = "Piece " + strings.Join(nums, ", ")
			if len(nums) > 1 {
				piece = "Pieces " + strings.Join(nums, ", ")
			}
			if l.BatchNo > 0 {
				piece += " of Batch " + twoDigits(l.BatchNo)
			}
		}
		lines = append(lines, strings.Join(nonEmpty(l.Name, about, piece, l.Promise, rupees(l.Total)), "\n"))
	}

	text := "◆\nNORAVÉ\n\n" + title + "\n\n" + lead + "\n\nOrder " + o.Number + "\n\n" + strings.Join(lines, "\n\n") +
		"\n\nTotal paid " + rupees(o.Total) + "\n\n" + button + ": " + link + "\n\nWith warm regards,\nNORAVÉ\nThe House of Western Couture\n"

	const sans = `font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;`
	var rows strings.Builder
	for _, l := range lines {
		parts := strings.Split(l, "\n")
		rows.WriteString(`<tr><td style="padding:16px 0;border-top:1px solid #e5e5e5;` + sans + `font-size:14px;line-height:1.7;color:#000000">`)
		for i, p := range parts {
			colour := "#7a7a7a"
			if i == 0 || i == len(parts)-1 {
				colour = "#000000"
			}
			rows.WriteString(`<div style="color:` + colour + `">` + html.EscapeString(p) + `</div>`)
		}
		rows.WriteString(`</td></tr>`)
	}
	body := `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
		`<meta name="color-scheme" content="light"><title>` + html.EscapeString(subject) + `</title></head>` +
		`<body style="margin:0;padding:0;background:#ffffff;color:#000000">` +
		`<div style="max-width:480px;margin:0 auto;padding:48px 24px;font-family:Georgia,'Times New Roman',serif">` +
		`<p style="margin:0 0 10px;text-align:center;font-size:10px;line-height:1">&#9670;</p>` +
		`<p style="margin:0 0 40px;padding-left:0.42em;text-align:center;font-size:15px;letter-spacing:0.42em">NORAVÉ</p>` +
		`<div style="border-top:1px solid #000000;width:32px;margin:0 auto 40px"></div>` +
		`<p style="margin:0 0 12px;font-size:22px;font-style:italic;text-align:center">` + html.EscapeString(title) + `</p>` +
		`<p style="margin:0 0 32px;` + sans + `font-size:14px;line-height:1.7;color:#7a7a7a;text-align:center">` + html.EscapeString(lead) + `</p>` +
		`<p style="margin:0 0 8px;` + sans + `font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#7a7a7a">Order ` + html.EscapeString(o.Number) + `</p>` +
		`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">` + rows.String() +
		`<tr><td style="padding:16px 0;border-top:1px solid #000000;` + sans + `font-size:15px">Total paid <span style="float:right">` + html.EscapeString(rupees(o.Total)) + `</span></td></tr></table>` +
		`<p style="margin:32px 0 48px;text-align:center"><a href="` + html.EscapeString(link) + `" style="` + sans + `display:inline-block;padding:14px 28px;background:#000000;color:#ffffff;text-decoration:none;font-size:11px;letter-spacing:0.2em;text-transform:uppercase">` + html.EscapeString(button) + `</a></p>` +
		`<div style="border-top:1px solid #e5e5e5;margin:0 0 24px"></div>` +
		`<p style="margin:0;` + sans + `font-size:12px;line-height:1.7;color:#7a7a7a;text-align:center">With warm regards,<br>NORAVÉ, The House of Western Couture</p>` +
		`</div></body></html>`
	return Letter{To: to, Subject: subject, Text: text, HTML: body}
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
