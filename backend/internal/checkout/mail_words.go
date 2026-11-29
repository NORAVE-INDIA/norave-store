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
	mdEscape  = strings.NewReplacer(`\`, `\\`, "`", "\\`", "*", `\*`, "_", `\_`, "[", `\[`, "]", `\]`, "<", `\<`, ">", `\>`, "#", `\#`, "|", `\|`, "!", `\!`)
	tagRe     = regexp.MustCompile(`<[^>]+>`)
	blankRuns = regexp.MustCompile(`\n{3,}`)
	// goldmark's defaults leave raw HTML out and drop unsafe link addresses (javascript: and the like).
	markdown = goldmark.New()
)

// defaultWordsOf is the built in wording of a kind; an unknown kind gets the Order confirmed words.
func defaultWordsOf(kind string) emailWords {
	if w, ok := defaultWords[kind]; ok {
		return w
	}
	return defaultWords[MailPaid]
}

// publishedWords is the wording Mission Control published for a kind, filled up with the default.
func publishedWords(sitePayload []byte, kind string) emailWords {
	w := defaultWordsOf(kind)
	var site struct {
		Emails map[string]emailWords `json:"emails"`
	}
	if len(sitePayload) == 0 || json.Unmarshal(sitePayload, &site) != nil {
		return w
	}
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
		return mdEscape.Replace(one(vals[m[1:len(m)-1]]))
	})
	title, rest, ok := strings.Cut(strings.TrimSpace(body), "\n\n")
	if !ok {
		title, rest = "", title
	}
	bodyHTML := emailHTML(rest)
	out := filledWords{Subject: one(subject), BodyHTML: bodyHTML, Body: plainOf(bodyHTML)}
	if title != "" {
		inline := strings.TrimSuffix(strings.TrimPrefix(emailHTML(title), `<p style="margin:0 0 12px">`), "</p>")
		out.TitleHTML, out.Title = inline, plainOf(inline)
	}
	return out, true
}

// emailHTML renders Markdown and gives the tags the inline styles email programs need.
func emailHTML(src string) string {
	var b bytes.Buffer
	if markdown.Convert([]byte(src), &b) != nil {
		return "<p>" + html.EscapeString(src) + "</p>"
	}
	return strings.NewReplacer(
		"<p>", `<p style="margin:0 0 12px">`,
		"<a href=", `<a style="color:#000000;text-decoration:underline" href=`,
		"<ul>", `<ul style="margin:0 0 12px;padding-left:20px;text-align:left">`,
		"<ol>", `<ol style="margin:0 0 12px;padding-left:20px;text-align:left">`,
	).Replace(strings.TrimSpace(b.String()))
}

// plainOf is rendered HTML as plain text for the text part of the email.
func plainOf(h string) string {
	h = strings.NewReplacer("</p>", "\n\n", "</li>", "\n", "<li>", "- ").Replace(h)
	lines := strings.Split(html.UnescapeString(tagRe.ReplaceAllString(h, "")), "\n")
	for i, l := range lines {
		lines[i] = strings.TrimSpace(l)
	}
	return strings.TrimSpace(blankRuns.ReplaceAllString(strings.Join(lines, "\n"), "\n\n"))
}
