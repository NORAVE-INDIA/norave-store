package checkout

import (
	"context"
	"strings"
	"testing"
)

// orderLetter is an order email in the default wording.
func orderLetter(to string, o OrderPage, kind, storeURL string) Letter {
	return letterFrom(context.Background(), to, o, kind, storeURL, defaultWordsOf(kind))
}

func TestOrderEmailWords(t *testing.T) {
	o := OrderPage{OrderLine: OrderLine{Number: "NRV-1001", Tracking: "SR123456"}, Address: &ShipTo{Name: "Test *Shopper*", Line1: "12 <b>New</b> Road", City: "Noida", State: "Uttar Pradesh", Pincode: "201301"}}

	t.Run("every kind has default words", func(t *testing.T) {
		for _, k := range []string{MailPaid, MailUnfilled, MailCancelled, MailShipped, MailTracking, MailDelivered, MailAddress, MailNewDate, MailReturnAsked, MailReturnRefused, MailReturnPickup} {
			if w := defaultWords[k]; w.Subject == "" || !strings.Contains(w.Body, "\n\n") {
				t.Errorf("%s: %+v", k, w)
			}
		}
	})

	t.Run("the return pickup names the courier, the day and the tracking number", func(t *testing.T) {
		day := "2026-12-11"
		p := o
		p.ReturnNumber = "R-1028"
		p.Returns = []ReturnRequest{{Number: "R-1027"}, {Number: "R-1028", PickupCourier: "Delhivery", PickupTracking: "1490811234567", PickupOn: &day}}
		l := orderLetter("a@b.test", p, MailReturnPickup, "")
		if l.Subject != "Your pickup for order NRV-1001 is booked" || !strings.Contains(l.Text, "Delhivery comes for request R-1028 on Friday, 11 Dec. Its tracking number is 1490811234567.") {
			t.Fatalf("pickup email:\n%s\n%s", l.Subject, l.Text)
		}
		p.Returns[1].PickupOn = nil
		if l := orderLetter("a@b.test", p, MailReturnPickup, ""); !strings.Contains(l.Text, "R-1028 in the next few days.") {
			t.Fatalf("no day known:\n%s", l.Text)
		}
	})

	t.Run("published words are used, with Markdown", func(t *testing.T) {
		site := []byte(`{"emails":{"order_shipped":{"subject":"Packed and gone: {order_number}","body":"**Off it goes.**\n\nNumber {tracking}. See [our care guide](https://norave.in/care).\n\n<script>alert(1)</script>"}}}`)
		l := letterFrom(context.Background(), "a@b.test", o, MailShipped, "https://norave.in", publishedWords(site, MailShipped))
		if l.Subject != "Packed and gone: NRV-1001" {
			t.Fatalf("subject %q", l.Subject)
		}
		for _, want := range []string{"<strong>Off it goes.</strong>", "Number SR123456.", `href="https://norave.in/care"`} {
			if !strings.Contains(l.HTML, want) {
				t.Errorf("html lacks %q:\n%s", want, l.HTML)
			}
		}
		if strings.Contains(l.HTML, "<script>") || strings.Contains(l.Text, "**") {
			t.Errorf("raw HTML or Markdown marks got through:\n%s\n%s", l.HTML, l.Text)
		}
	})

	t.Run("a shopper's address cannot add formatting", func(t *testing.T) {
		l := orderLetter("a@b.test", o, MailAddress, "")
		if strings.Contains(l.HTML, "<em>") || strings.Contains(l.HTML, "<b>") || !strings.Contains(l.Text, "Test *Shopper*, 12 <b>New</b> Road") {
			t.Fatalf("address formatted:\n%s\n%s", l.HTML, l.Text)
		}
	})

	t.Run("words naming a detail this email lacks fall back to the default", func(t *testing.T) {
		site := []byte(`{"emails":{"order_paid":{"subject":"Thanks {tracking}","body":"Hi."}}}`)
		if l := letterFrom(context.Background(), "a@b.test", o, MailPaid, "", publishedWords(site, MailPaid)); l.Subject != "Order NRV-1001 confirmed" {
			t.Fatalf("subject %q", l.Subject)
		}
	})

	t.Run("one paragraph has no title", func(t *testing.T) {
		site := []byte(`{"emails":{"order_paid":{"body":"Your order {order_number} is confirmed."}}}`)
		l := letterFrom(context.Background(), "a@b.test", o, MailPaid, "", publishedWords(site, MailPaid))
		if strings.Contains(l.HTML, "font-size:22px") || !strings.Contains(l.Text, "Your order NRV-1001 is confirmed.") {
			t.Fatalf("one paragraph:\n%s", l.Text)
		}
	})

	t.Run("an unreadable site gives the defaults", func(t *testing.T) {
		if w := publishedWords([]byte("{not json"), MailCancelled); w != defaultWordsOf(MailCancelled) {
			t.Fatalf("%+v", w)
		}
	})

	t.Run("the lockup and the closing take the brand from Mission Control", func(t *testing.T) {
		site := []byte(`{"brand":{"name":"NORAVÉ","tagline":"The House of Western Couture"}}`)
		l := letterFrom(context.Background(), "a@b.test", o, MailPaid, "", publishedWords(site, MailPaid))
		if !strings.Contains(l.HTML, ">NORAVÉ</p>") || !strings.Contains(l.HTML, "Thank you for choosing NORAVÉ.") ||
			!strings.Contains(l.HTML, ">The House of Western Couture</p>") || !strings.Contains(l.Text, "Thank you for choosing NORAVÉ.") {
			t.Fatalf("brand not from the site:\n%s", l.HTML)
		}
		renamed := []byte(`{"brand":{"name":"House Test"}}`)
		if l := letterFrom(context.Background(), "a@b.test", o, MailPaid, "", publishedWords(renamed, MailPaid)); strings.Contains(l.HTML, "NORAVÉ") {
			t.Fatal("a typed brand name is still in the email")
		}
	})

	t.Run("links keep their address in the plain text part", func(t *testing.T) {
		site := []byte(`{"emails":{"order_paid":{"body":"Thank you.\n\nRead [our care guide](https://norave.in/care) or https://norave.in/help."}}}`)
		l := letterFrom(context.Background(), "a@b.test", o, MailPaid, "", publishedWords(site, MailPaid))
		if !strings.Contains(l.Text, "our care guide (https://norave.in/care)") || strings.Contains(l.Text, "https://norave.in/help (") {
			t.Fatalf("text:\n%s", l.Text)
		}
	})

	t.Run("a list first is not a title", func(t *testing.T) {
		site := []byte(`{"emails":{"order_paid":{"body":"- one\n- two\n\nThe rest."}}}`)
		l := letterFrom(context.Background(), "a@b.test", o, MailPaid, "", publishedWords(site, MailPaid))
		if strings.Contains(l.HTML, "font-size:22px") || !strings.Contains(l.HTML, "<li>one</li>") {
			t.Fatalf("html:\n%s", l.HTML)
		}
	})

	t.Run("an address starting like a list stays plain", func(t *testing.T) {
		odd := o
		odd.Address = &ShipTo{Name: "1. Test", Line1: "- Road", City: "Noida", State: "Uttar Pradesh", Pincode: "201301"}
		site := []byte(`{"emails":{"order_address":{"body":"New address.\n\n{address}"}}}`)
		l := letterFrom(context.Background(), "a@b.test", odd, MailAddress, "", publishedWords(site, MailAddress))
		if strings.Contains(l.HTML, "<ol") || strings.Contains(l.HTML, "<ul") || !strings.Contains(l.Text, "1. Test, - Road, Noida") {
			t.Fatalf("address:\n%s\n%s", l.HTML, l.Text)
		}
	})

	t.Run("the courier is never named, and a missing day still reads well", func(t *testing.T) {
		for _, k := range []string{MailPaid, MailShipped, MailTracking} {
			if l := orderLetter("a@b.test", o, k, ""); strings.Contains(l.HTML, "Shiprocket") || strings.Contains(strings.ToLower(l.Text), "courier") {
				t.Errorf("%s names the courier:\n%s", k, l.Text)
			}
		}
		if l := orderLetter("a@b.test", o, MailShipped, ""); !strings.Contains(l.Text, "Tracking number: SR123456") || strings.Count(l.Text, "SR123456") != 1 {
			t.Fatalf("shipped:\n%s", l.Text)
		}
		old := publishedWords([]byte(`{"emails":{"shipped":{"subject":"On its way","body":"With {courier}, number {tracking}."}}}`), MailShipped)
		if l := letterFrom(context.Background(), "a@b.test", o, MailShipped, "", old); strings.Contains(l.HTML, "Shiprocket") {
			t.Error("older words naming the courier fall back to the default")
		}
		if l := orderLetter("a@b.test", o, MailDelivered, ""); strings.Contains(l.Text, "arrived on .") {
			t.Fatalf("delivered:\n%s", l.Text)
		}
	})
}

// A team reply keeps its lines in the email, each its own paragraph, and nothing in it is read as formatting (S10a1-3).
func TestReplyKeepsItsLines(t *testing.T) {
	w := emailWords{Subject: "Reply on {ticket_number}", Body: "We have replied.\n\n{reply}"}
	out, ok := w.fill(map[string]string{"ticket_number": "T-1001", "reply": "We are sorry.\r\n\r\nA *new* belt leaves us tomorrow.\n"})
	if !ok {
		t.Fatal("fill refused")
	}
	if n := strings.Count(out.BodyHTML, "<p "); n != 2 {
		t.Errorf("two paragraphs, got %d: %s", n, out.BodyHTML)
	}
	if strings.Contains(out.BodyHTML, "<em>") || !strings.Contains(out.Body, "A *new* belt") {
		t.Errorf("the stars stay as typed, never italics: %s / %s", out.BodyHTML, out.Body)
	}
}

// Web mail pages restyle an h1 in their own font (a temporary mail site showed the title in a typewriter face), so the
// title is a heading block whose inline style decides its look; delivery reads as complimentary, like the checkout.
func TestOrderEmailTitleAndDelivery(t *testing.T) {
	l := orderLetter("a@b.test", OrderPage{OrderLine: OrderLine{Number: "NRV-1001"}}, MailPaid, "https://norave.in")
	if strings.Contains(l.HTML, "<h1") || !strings.Contains(l.HTML, `role="heading" aria-level="1"`) {
		t.Fatal("the title must be a styled heading block, never an h1")
	}
	if !strings.Contains(l.HTML, "Complimentary") || !strings.Contains(l.Text, "Delivery Complimentary") || strings.Contains(l.HTML, ">Free<") {
		t.Fatal("delivery must read as complimentary in both the HTML and the text")
	}
}

// Phase 7, 7b2: an order paid with a redeem code says the code and its saving between the subtotal and delivery, in
// the HTML and the text, so the figures add up to what was paid; without a code there is no such line.
func TestOrderEmailWithACode(t *testing.T) {
	o := OrderPage{OrderLine: OrderLine{Number: "NRV-1001", Total: 315000, Discount: 34900, Code: "WELCOME10"}, Subtotal: 349900,
		Lines: []OrderPiece{{Name: "Ranch Hat", Quantity: 1, Price: 349900, Total: 349900, Discount: 34900}}}
	l := orderLetter("a@b.test", o, MailPaid, "https://norave.in")
	for _, want := range []string{"Code WELCOME10", "−₹349", "₹3,150"} {
		if !strings.Contains(l.HTML, want) || !strings.Contains(l.Text, want) {
			t.Errorf("the email misses %q", want)
		}
	}
	if !strings.Contains(l.Text, "Subtotal ₹3,499\nCode WELCOME10 −₹349\nDelivery Complimentary\nTotal paid ₹3,150") {
		t.Errorf("text sums:\n%s", l.Text)
	}
	o.Discount, o.Code = 0, ""
	if l := orderLetter("a@b.test", o, MailPaid, "https://norave.in"); strings.Contains(l.Text, "Code ") || strings.Contains(l.HTML, "−") {
		t.Error("a saving line without a code")
	}
}
