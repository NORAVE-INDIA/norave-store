// Package mailframe is the house frame of every email the store sends a shopper (sign in codes, order emails,
// campaigns), in the new store's look (frontend src/v2/palette.ts): Reel's warm paper, the diamond and wordmark on
// the paper, a white sheet with the store's round corners, Maison's ink words, spaced capitals for labels and the
// ink pill for the one button. Mission Control's own shopper emails (a code kept for someone, the invoice email)
// wear the same look (its internal/platform/mail/customer_render.go). Email cannot use the store's theme tokens, so
// the colours are written here; the house fonts load where the mail app allows web fonts, elsewhere Georgia and
// Helvetica. Only the look lives here; the words stay with the email that writes them.
package mailframe

import (
	"html"
	"strings"
)

// Styles for inline use. Serif asks for level figures, so a price or a code never rises and falls.
const (
	Serif = `font-family:'Cormorant Garamond',Gelasio,Georgia,'Times New Roman',serif;font-variant-numeric:lining-nums;`
	// Wordmark is the logo's face: Gelasio, as the store's Wordmark (--font-wordmark), never the headline face.
	Wordmark = `font-family:Gelasio,Georgia,'Times New Roman',serif;`
	Sans     = `font-family:Inter,-apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif;`
	Ink      = `color:#151412;`
	Soft     = `color:#4a463f;` // words read in the body, a step softer than the ink
	Muted    = `color:#6b665e;`
	Label    = Sans + `font-size:10px;line-height:1.4;font-weight:600;letter-spacing:0.22em;text-transform:uppercase;color:#6b665e;`
	Rule     = `border-top:1px solid #e4e0d8;`
	// InkRule is the strong line under a table's labels.
	InkRule = `border-bottom:1px solid #151412;`
	// Paper is the page around the sheet.
	Paper = "#f4f3f0"
)

// Open starts the email: the head, the first words a mail app shows beside the subject, the paper, the lockup on
// it (the diamond, the wordmark and the line under it), then the white sheet the words sit on.
func Open(b *strings.Builder, subject, preview, brand, line string) {
	esc := html.EscapeString
	b.WriteString(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
		`<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>` + esc(subject) + `</title>` +
		`<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;1,500&amp;family=Gelasio:ital,wght@0,400;0,500;1,400&amp;family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">` +
		`<style>@media (max-width:620px){.nv-card{padding:40px 22px 36px !important}.nv-title{font-size:28px !important}.nv-mark{font-size:21px !important}}</style>` +
		`</head><body style="margin:0;padding:0;background:` + Paper + `">`)
	b.WriteString(`<div style="display:none;max-height:0;overflow:hidden;opacity:0">` + esc(preview) + `</div>`)
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:` + Paper + `"><tr><td align="center" style="padding:44px 14px">`)
	b.WriteString(`<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0">`)
	b.WriteString(`<tr><td align="center" style="padding:0 0 30px">`)
	b.WriteString(`<p style="margin:0 0 12px;font-size:12px;line-height:1;` + Ink + `">&#9670;</p>`)
	b.WriteString(`<p class="nv-mark" style="margin:0;padding-left:0.42em;` + Wordmark + `font-size:25px;line-height:1.2;font-weight:400;letter-spacing:0.42em;text-transform:uppercase;` + Ink + `">` + esc(brand) + `</p>`)
	if line != "" {
		b.WriteString(`<p style="margin:10px 0 0;padding-left:0.4em;` + Sans + `font-size:9px;line-height:1;letter-spacing:0.4em;text-transform:uppercase;` + Muted + `">` + esc(line) + `</p>`)
	}
	b.WriteString(`</td></tr><tr><td class="nv-card" style="background:#ffffff;border:1px solid #e4e0d8;border-radius:22px;padding:52px 48px 44px">`)
}

// Button is the one action: the ink pill.
func Button(b *strings.Builder, label, link string) {
	esc := html.EscapeString
	b.WriteString(`<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:44px auto 48px;border-collapse:separate"><tr>` +
		`<td style="background:#151412;border-radius:999px"><a href="` + esc(link) + `" style="display:inline-block;padding:15px 34px;border-radius:999px;` + Sans +
		`font-size:14px;line-height:1;font-weight:600;color:#ffffff;text-decoration:none">` + esc(label) + `</a></td></tr></table>`)
}

// Closing is the close of the letter: the diamond, the closing words in the serif and the house's line under them.
func Closing(b *strings.Builder, words, tagline string) {
	esc := html.EscapeString
	b.WriteString(`<p style="margin:0 0 14px;text-align:center;font-size:10px;line-height:1;` + Ink + `">&#9670;</p>`)
	b.WriteString(`<p style="margin:0;text-align:center;` + Serif + `font-size:20px;line-height:1.5;font-style:italic;` + Ink + `">` + esc(words) + `</p>`)
	if tagline != "" {
		b.WriteString(`<p style="margin:12px 0 0;padding-left:0.22em;text-align:center;` + Label + `">` + esc(tagline) + `</p>`)
	}
}

// Close ends the sheet and the page.
const Close = `</td></tr></table></td></tr></table></body></html>`
