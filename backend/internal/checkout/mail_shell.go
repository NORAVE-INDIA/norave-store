package checkout

import (
	"html"
	"strings"
)

// The house frame every email to a shopper shares (order emails and campaign emails): the page around the card,
// the lockup at the top and the closing at the end. Email cannot use the store's theme tokens, so the colours are
// the brand's own; Gelasio and Inter load where the mail app allows web fonts, elsewhere Georgia and Helvetica.
const (
	mailSerif = `font-family:Gelasio,Georgia,'Times New Roman',serif;`
	mailSans  = `font-family:Inter,'Helvetica Neue',Helvetica,Arial,sans-serif;`
	mailInk   = `color:#000000;`
	mailGrey  = `color:#5f5f5f;` // the brand grey made dark enough to read on white
	mailLabel = mailSans + `font-size:10px;line-height:1.4;letter-spacing:0.28em;text-transform:uppercase;color:#6b6b6b;`
	mailRule  = `border-top:1px solid #e6e3dd;`
)

// writeMailOpen starts the email: the head, the first words a mail app shows beside the subject, the page and the
// card, then the lockup (the diamond, the wordmark, ESTD 2026 and a rule in ink).
func writeMailOpen(b *strings.Builder, subject, preview, brand string) {
	esc := html.EscapeString
	b.WriteString(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
		`<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>` + esc(subject) + `</title>` +
		`<link href="https://fonts.googleapis.com/css2?family=Gelasio:ital,wght@0,400;0,500;1,400&amp;family=Inter:wght@400;500&amp;display=swap" rel="stylesheet">` +
		`<style>@media (max-width:620px){.nv-card{padding:40px 22px 36px !important}.nv-title{font-size:26px !important}.nv-mark{font-size:20px !important}}</style>` +
		`</head><body style="margin:0;padding:0;background:#f4f2ee">`)
	b.WriteString(`<div style="display:none;max-height:0;overflow:hidden;opacity:0">` + esc(preview) + `</div>`)
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee"><tr><td align="center" style="padding:32px 12px">`)
	b.WriteString(`<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e6e3dd">`)
	b.WriteString(`<tr><td class="nv-card" style="padding:56px 56px 48px">`)
	b.WriteString(`<p style="margin:0 0 16px;text-align:center;font-size:13px;line-height:1;` + mailInk + `">&#9670;</p>`)
	b.WriteString(`<p class="nv-mark" style="margin:0;padding-left:0.5em;text-align:center;` + mailSerif + `font-size:24px;line-height:1.2;letter-spacing:0.5em;text-transform:uppercase;` + mailInk + `">` + esc(brand) + `</p>`)
	b.WriteString(`<p style="margin:10px 0 40px;padding-left:0.45em;text-align:center;` + mailSans + `font-size:9px;letter-spacing:0.45em;color:#6b6b6b">ESTD 2026</p>`)
	b.WriteString(`<div style="border-top:1px solid #000000;margin:0 0 44px;font-size:0;line-height:0">&nbsp;</div>`)
}

// writeMailButton is the one action: an ink button.
func writeMailButton(b *strings.Builder, label, link string) {
	esc := html.EscapeString
	b.WriteString(`<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:48px auto 52px"><tr>` +
		`<td style="background:#000000"><a href="` + esc(link) + `" style="display:inline-block;padding:17px 40px;` + mailSans +
		`font-size:11px;line-height:1;letter-spacing:0.28em;text-transform:uppercase;color:#ffffff;text-decoration:none">` + esc(label) + `</a></td></tr></table>`)
}

// writeMailClosing is the closing, as on the invoice: the diamond, the thank you and the house's line.
func writeMailClosing(b *strings.Builder, brand, tagline string) {
	esc := html.EscapeString
	b.WriteString(`<p style="margin:0 0 14px;text-align:center;font-size:10px;line-height:1;` + mailInk + `">&#9670;</p>`)
	b.WriteString(`<p style="margin:0;text-align:center;` + mailSerif + `font-size:17px;line-height:1.5;font-style:italic;` + mailInk + `">Thank you for choosing ` + esc(brand) + `.</p>`)
	if tagline != "" {
		b.WriteString(`<p style="margin:12px 0 0;padding-left:0.28em;text-align:center;` + mailLabel + `">` + esc(tagline) + `</p>`)
	}
}

// mailClose ends the card and the page.
const mailClose = `</td></tr></table></td></tr></table></body></html>`
