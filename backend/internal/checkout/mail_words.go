package checkout

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"html"
	"regexp"
	"strings"

	"github.com/yuin/goldmark"
)

// The words of the order emails come from Mission Control's email wording screen (Site settings, emails), as the
// golden rule asks (13b-2d). Mission Control publishes only what someone changed, under "order_<kind>" in the site
// payload's "emails"; anything not changed is the default here, the same words Mission Control shows as its
// default (its test compares the two). The first paragraph of the body is the email's title, the rest its words,
// in the same Markdown the store shows elsewhere: paragraphs, bold, italic, links and lists.

//go:embed order_emails.json
var defaultWordsRaw []byte

// emailWords is the subject and body of one order email, with details written {name}.
type emailWords struct {
	Subject string `json:"subject"`
	Body    string `json:"body"`
	// The house's name and line from Brand and site in Mission Control, for the lockup and the closing.
	Brand   string `json:"-"`
	Tagline string `json:"-"`
	// CareEmail is customer care's email from Brand and site: where an answer to the email goes.
	CareEmail string `json:"-"`
	// Seller is who the receipt and refund vouchers name (13c-4), from Seller details; nil leaves the block out.
	Seller *Seller `json:"-"`
}

// Seller is the business as a GST voucher names it.
type Seller struct {
	LegalName, TradeName, GSTIN, StateCode, Address, Signatory, SignatoryTitle string
}

var defaultWords = func() map[string]emailWords {
	out := map[string]emailWords{}
	if err := json.Unmarshal(defaultWordsRaw, &out); err != nil {
		panic("order_emails.json: " + err.Error())
	}
	return out
}()

var (
	detailRe  = regexp.MustCompile(`\{([a-z_]+)\}`)
	tagRe     = regexp.MustCompile(`<[^>]+>`)
	linkRe    = regexp.MustCompile(`<a [^>]*href="([^"]*)"[^>]*>(.*?)</a>`)
	blankRuns = regexp.MustCompile(`\n{3,}`)
	// goldmark's defaults leave raw HTML out and drop unsafe link addresses (javascript: and the like).
	markdown = goldmark.New()
)

// mdEscape makes a detail plain text in Markdown: every ASCII punctuation mark gets a backslash, which Markdown
// shows as the mark itself, so a name or address can never become a link, a list or bold.
func mdEscape(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r < 128 && strings.ContainsRune("!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~", r) {
			b.WriteByte('\\')
		}
		b.WriteRune(r)
	}
	return b.String()
}

// defaultWordsOf is the built in wording of a kind; an unknown kind gets the Order confirmed words.
func defaultWordsOf(kind string) emailWords {
	w, ok := defaultWords[kind]
	if !ok {
		w = defaultWords[MailPaid]
	}
	// Mission Control's starting brand, used only when its published site cannot be read.
	w.Brand, w.Tagline = "NORAVÉ", "The House of Western Couture"
	return w
}

// publishedWords is the wording Mission Control published for a kind, filled up with the default.
func publishedWords(sitePayload []byte, kind string) emailWords {
	w := defaultWordsOf(kind)
	var site struct {
		Emails map[string]emailWords `json:"emails"`
		Brand  struct {
			Name    string `json:"name"`
			Tagline string `json:"tagline"`
		} `json:"brand"`
		Contact struct {
			Email string `json:"email"`
		} `json:"contact"`
	}
	if len(sitePayload) == 0 || json.Unmarshal(sitePayload, &site) != nil {
		return w
	}
	if n := strings.TrimSpace(site.Brand.Name); n != "" {
		w.Brand = n
	}
	if t := strings.TrimSpace(site.Brand.Tagline); t != "" {
		w.Tagline = t
	}
	w.CareEmail = strings.TrimSpace(site.Contact.Email)
	if e, ok := site.Emails["order_"+kind]; ok {
		if strings.TrimSpace(e.Subject) != "" {
			w.Subject = e.Subject
		}
		if strings.TrimSpace(e.Body) != "" {
			w.Body = e.Body
		}
	}
	return w
}

// manyLines are the details written in several lines (S10a1-3), kept as paragraphs in the email.
var manyLines = map[string]bool{"reply": true, "outcome": true}

// filledWords is an email's words with its details put in.
type filledWords struct {
	Subject   string
	TitleHTML string // the first paragraph, inline
	BodyHTML  string // the rest
	Title     string // the same as plain text
	Body      string
}

// fill puts the details in. It answers false when the words name a detail this email does not have, so the
// caller sends the default instead of a literal {name}.
func (w emailWords) fill(vals map[string]string) (filledWords, bool) {
	for _, m := range detailRe.FindAllStringSubmatch(w.Subject+w.Body, -1) {
		if _, ok := vals[m[1]]; !ok {
			return filledWords{}, false
		}
	}
	one := func(s string) string { return strings.Join(strings.Fields(s), " ") }
	subject := detailRe.ReplaceAllStringFunc(w.Subject, func(m string) string { return one(vals[m[1:len(m)-1]]) })
	body := detailRe.ReplaceAllStringFunc(strings.ReplaceAll(w.Body, "\r\n", "\n"), func(m string) string {
		name := m[1 : len(m)-1]
		if !manyLines[name] {
			return mdEscape(one(vals[name]))
		}
		// A team reply or an outcome keeps its lines: each becomes its own paragraph, every line escaped.
		var lines []string
		for _, l := range strings.Split(strings.ReplaceAll(vals[name], "\r\n", "\n"), "\n") {
			if l = one(l); l != "" {
				lines = append(lines, mdEscape(l))
			}
		}
		return strings.Join(lines, "\n\n")
	})
	body = strings.TrimSpace(body)
	out := filledWords{Subject: one(subject)}
	// The first block is the title when it is a plain paragraph or a heading ("# The winter hat"); a list or other
	// block stays in the body.
	if first, rest, ok := strings.Cut(body, "\n\n"); ok {
		if inner, isTitle := titleOf(emailHTML(first)); isTitle {
			out.TitleHTML = inner
			out.Title = plainOf(out.TitleHTML)
			body = rest
		}
	}
	out.BodyHTML = emailHTML(body)
	out.Body = plainOf(out.BodyHTML)
	return out, true
}

// titleOf is the words inside a block that is one plain paragraph or one heading, the shapes a title may take.
func titleOf(h string) (string, bool) {
	blocks := 0
	for _, end := range []string{"</p>", "</h1>", "</h2>", "</h3>", "</h4>", "</li>", "</blockquote>", "</pre>"} {
		blocks += strings.Count(h, end)
	}
	for _, tag := range []string{"p", "h1", "h2", "h3"} {
		end := "</" + tag + ">"
		if blocks == 1 && strings.HasPrefix(h, "<"+tag+" ") && strings.HasSuffix(h, end) {
			return h[strings.Index(h, ">")+1 : len(h)-len(end)], true
		}
	}
	return "", false
}

// emailHTML renders Markdown and gives the tags the inline styles email programs need.
func emailHTML(src string) string {
	var b bytes.Buffer
	if markdown.Convert([]byte(src), &b) != nil {
		return "<p>" + html.EscapeString(src) + "</p>"
	}
	return strings.NewReplacer(
		"<p>", `<p style="margin:0 0 12px">`,
		"<a href=", `<a style="color:#151412;text-decoration:underline;text-underline-offset:3px" href=`,
		// Headings in the house serif, never the mail app's own bold sans.
		"<h1>", `<h1 style="margin:0 0 14px;`+mailSerif+`font-size:30px;line-height:1.2;font-weight:500;`+mailInk+`">`,
		"<h2>", `<h2 style="margin:0 0 12px;`+mailSerif+`font-size:24px;line-height:1.25;font-weight:500;`+mailInk+`">`,
		"<h3>", `<h3 style="margin:0 0 10px;`+mailSerif+`font-size:20px;line-height:1.3;font-weight:500;`+mailInk+`">`,
		"<ul>", `<ul style="margin:0 0 12px;padding-left:20px;text-align:left">`,
		"<ol>", `<ol style="margin:0 0 12px;padding-left:20px;text-align:left">`,
	).Replace(strings.TrimSpace(b.String()))
}

// plainOf is rendered HTML as plain text for the text part of the email.
func plainOf(h string) string {
	h = linkRe.ReplaceAllStringFunc(h, func(a string) string {
		m := linkRe.FindStringSubmatch(a)
		if tagRe.ReplaceAllString(m[2], "") == html.UnescapeString(m[1]) {
			return m[2] // a bare address already shows itself
		}
		return m[2] + " (" + m[1] + ")"
	})
	h = strings.NewReplacer("</p>", "\n\n", "</li>", "\n", "<li>", "- ").Replace(h)
	lines := strings.Split(html.UnescapeString(tagRe.ReplaceAllString(h, "")), "\n")
	for i, l := range lines {
		lines[i] = strings.TrimSpace(l)
	}
	return strings.TrimSpace(blankRuns.ReplaceAllString(strings.Join(lines, "\n"), "\n\n"))
}
