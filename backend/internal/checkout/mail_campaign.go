package checkout

import (
	"html"
	"net/url"
	"regexp"
	"strings"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/mailframe"
)

// CampaignLetterIn is one campaign email to one person (Phase 15). The words are Markdown written in Mission
// Control; {first_name} is the one detail they may use.
type CampaignLetterIn struct {
	To, FullName           string
	Subject, Body          string
	ButtonLabel, ButtonURL string // the button's store path (/products/x) or "" for none
	Code                   string // the campaign code its links carry (utm_campaign)
	StoreURL               string // the store's own address
	Brand, Tagline         string
	Unsubscribe            string // the page the visible unsubscribe link opens
	Why                    string // why the person gets it, the line beside Unsubscribe
	// Image is the campaign's 16:9 picture on the store's media host, or "" for none; ImageAlt describes it.
	Image, ImageAlt string
}

var (
	hrefRe = regexp.MustCompile(`href="([^"]*)"`)
	// The name detail for a person with no name: at the start of a line with the comma after it, or anywhere with
	// the spaces before it.
	nameAtStart = regexp.MustCompile(`(?m)^\{first_name\}[,:;]?[ \t]*`)
	nameInLine  = regexp.MustCompile(`[ \t]*\{first_name\}`)
)

// withoutName takes {first_name} out for a person with no name, so "Hello {first_name}, the batch is open" reads
// "Hello, the batch is open" and never "Hello , the batch is open".
func withoutName(s string) string {
	return nameInLine.ReplaceAllString(nameAtStart.ReplaceAllString(s, ""), "")
}

// tagLink makes a store link whole and adds the campaign's tags, so the visit shows as this campaign's in
// Visitors and Funnel. A link to another https site or a mailto stays as it is; anything else (//host, /\host,
// http, javascript) becomes the store's home, so an email can never lead somewhere unsafe.
func tagLink(raw, storeURL, code string) string {
	store, err := url.Parse(storeURL)
	if err != nil || store.Host == "" {
		return raw
	}
	u, err := url.Parse(raw)
	switch {
	case err == nil && strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "//") && !strings.HasPrefix(raw, "/\\"):
		u = store.ResolveReference(u)
	case err == nil && (u.Scheme == "https" && u.Host != "" || u.Scheme == "mailto"):
	default:
		u = store.ResolveReference(&url.URL{Path: "/"})
	}
	if !strings.EqualFold(u.Host, store.Host) || u.Scheme == "mailto" {
		return u.String()
	}
	q := u.Query()
	q.Set("utm_source", "email")
	q.Set("utm_medium", "email")
	q.Set("utm_campaign", code)
	u.RawQuery = q.Encode()
	return u.String()
}

// tagLinks tags every link in rendered HTML.
func tagLinks(h, storeURL, code string) string {
	return hrefRe.ReplaceAllStringFunc(h, func(m string) string {
		raw := html.UnescapeString(m[len(`href="`) : len(m)-1])
		return `href="` + html.EscapeString(tagLink(raw, storeURL, code)) + `"`
	})
}

// firstName is the first word of a name, or "" (the words then read without it).
func firstName(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return ""
}

// CampaignLetter writes a campaign email in the house frame: the lockup, a serif title (the body's first
// paragraph), the words, one button, the closing, and why the person gets it with a plain unsubscribe link. The
// words can name {first_name}; any other {name} stays as typed (Mission Control refuses it before it is sent).
func CampaignLetter(in CampaignLetterIn) Letter {
	w := emailWords{Subject: in.Subject, Body: in.Body}
	first := firstName(in.FullName)
	if first == "" {
		w = emailWords{Subject: withoutName(in.Subject), Body: withoutName(in.Body)}
	}
	words, ok := w.fill(map[string]string{"first_name": first})
	if !ok {
		// A detail this email does not have: shown as typed rather than dropping the email.
		words, _ = emailWords{Subject: in.Subject, Body: mdEscape(in.Body)}.fill(map[string]string{})
	}
	brand := nonEmpty(in.Brand, "NORAVÉ")[0]
	esc := html.EscapeString
	button := ""
	if in.ButtonLabel != "" && in.ButtonURL != "" {
		button = tagLink(in.ButtonURL, in.StoreURL, in.Code)
	}
	why := nonEmpty(in.Why, "You are getting this because you asked "+brand+" for news and offers.")[0]

	var b strings.Builder
	writeMailOpen(&b, words.Subject, nonEmpty(words.Title, words.Subject)[0], brand)
	if in.Image != "" {
		// The picture leads, with the store's softer inner corners; a phone shrinks it. A tap opens the button's page.
		img := `<img src="` + esc(in.Image) + `" alt="` + esc(in.ImageAlt) + `" width="504" style="display:block;width:100%;max-width:504px;height:auto;border:0;border-radius:16px">`
		if button != "" {
			img = `<a href="` + esc(button) + `" style="text-decoration:none">` + img + `</a>`
		}
		b.WriteString(`<div style="margin:0 0 44px">` + img + `</div>`)
	}
	if words.TitleHTML != "" {
		// The title large in the house serif, then the store's ornament: a hairline, the diamond, a hairline.
		b.WriteString(`<div class="nv-title" role="heading" aria-level="1" style="margin:0 auto;max-width:460px;text-align:center;` + mailSerif + `font-size:38px;line-height:1.15;font-weight:500;letter-spacing:-0.005em;` + mailInk + `">` + tagLinks(words.TitleHTML, in.StoreURL, in.Code) + `</div>`)
		b.WriteString(`<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 26px"><tr>` +
			`<td style="width:44px;` + mailRule + `font-size:0;line-height:0">&nbsp;</td>` +
			`<td style="padding:0 12px;font-size:9px;line-height:1;` + mailInk + `">&#9670;</td>` +
			`<td style="width:44px;` + mailRule + `font-size:0;line-height:0">&nbsp;</td></tr></table>`)
	}
	b.WriteString(`<div style="margin:0 auto 12px;max-width:430px;text-align:center;` + mailSans + `font-size:16px;line-height:1.8;` + mailGrey + `">` + tagLinks(words.BodyHTML, in.StoreURL, in.Code) + `</div>`)
	if button != "" {
		writeMailButton(&b, in.ButtonLabel, button)
	} else {
		b.WriteString(`<div style="height:40px;font-size:0;line-height:0">&nbsp;</div>`)
	}
	writeMailClosing(&b, brand, in.Tagline)
	b.WriteString(`<p style="margin:40px 0 0;text-align:center;` + mailSans + `font-size:12px;line-height:1.6;` + mailframe.Muted + `">` + esc(why) +
		` <a href="` + esc(in.Unsubscribe) + `" style="` + mailframe.Muted + `text-decoration:underline">Unsubscribe</a></p>`)
	b.WriteString(mailClose)

	text := "◆\n" + brand + "\n\n" + strings.TrimSpace(words.Title+"\n\n"+words.Body) + "\n\n"
	if button != "" {
		text += in.ButtonLabel + ": " + button + "\n\n"
	}
	text += "◆\nThank you for choosing " + brand + ".\n" + in.Tagline + "\n\n" + why + "\nUnsubscribe: " + in.Unsubscribe + "\n"
	return Letter{To: in.To, Subject: words.Subject, Text: text, HTML: b.String()}
}

// House is the house's name and line from Brand and site in Mission Control's published site, the same the order
// emails use; the defaults when they are not set.
func House(sitePayload []byte) (brand, tagline string) {
	w := publishedWords(sitePayload, MailPaid)
	return nonEmpty(w.Brand, "NORAVÉ")[0], w.Tagline
}
