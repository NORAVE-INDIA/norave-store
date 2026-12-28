package checkout

import (
	"strings"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/mailframe"
)

// The house frame every email to a shopper shares (order emails and campaign emails): the paper, the lockup and the
// sheet, the one button and the closing. The look itself is in platform/mailframe, shared with the sign in email.
const (
	mailSerif = mailframe.Serif
	mailSans  = mailframe.Sans
	mailInk   = mailframe.Ink
	mailGrey  = mailframe.Soft
	mailLabel = mailframe.Label
	mailRule  = mailframe.Rule
)

// writeMailOpen starts the email: the head, the first words a mail app shows beside the subject, the paper, the
// lockup (the diamond, the wordmark, ESTD 2026) and the sheet.
func writeMailOpen(b *strings.Builder, subject, preview, brand string) {
	mailframe.Open(b, subject, preview, brand, "ESTD 2026")
}

// writeMailWords is an email's title and words, centred. The title is a div that reads as a heading, not an h1: some
// web mail pages restyle every h1 in a message with their own font (a temporary mail site showed it in a typewriter
// face), and an inline style cannot win against that.
func writeMailWords(b *strings.Builder, w filledWords) {
	if w.TitleHTML != "" {
		b.WriteString(`<div class="nv-title" role="heading" aria-level="1" style="margin:0 0 18px;text-align:center;` + mailSerif + `font-size:32px;line-height:1.2;font-weight:400;` + mailInk + `">` + w.TitleHTML + `</div>`)
	}
	b.WriteString(`<div style="margin:0 auto 44px;max-width:440px;text-align:center;` + mailSans + `font-size:15px;line-height:1.75;` + mailGrey + `">` + w.BodyHTML + `</div>`)
}

// writeMailButton is the one action: the ink pill.
func writeMailButton(b *strings.Builder, label, link string) {
	mailframe.Button(b, label, link)
}

// writeMailClosing is the closing, as on the invoice: the diamond, the thank you and the house's line.
func writeMailClosing(b *strings.Builder, brand, tagline string) {
	mailframe.Closing(b, "Thank you for choosing "+brand+".", tagline)
}

// mailClose ends the sheet and the page.
const mailClose = mailframe.Close
