// Package pages serves the pages of sections Mission Control published: the home page and content pages. The
// payload is read tolerantly, so one bad section is left out and never takes a page, or the store, down.
package pages

import (
	"encoding/json"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

// The most a products section may ask for, as Mission Control allows (backend internal/site pages_types.go).
const (
	maxShowCount = 24
	maxViewAll   = 30 // also a button's words: the same limit as Mission Control's button labels
	// maxOffersBox is the words beside a signup's offers box, the same limit as Mission Control's.
	maxOffersBox = 120
	// maxExcerpt is the few words under a story on the Journal, the same limit as Mission Control's.
	maxExcerpt = 200
)

// CTA is a button on a section.
type CTA struct {
	Label string `json:"label"`
	Href  string `json:"href"`
}

// Section is one block of a page. Which fields are filled depends on its type; the rest stay empty and are left
// out of the answer.
type Section struct {
	ID          string `json:"id"`
	Type        string `json:"type"`
	Eyebrow     string `json:"eyebrow,omitempty"`
	Headline    string `json:"headline,omitempty"`
	Heading     string `json:"heading,omitempty"`
	Body        string `json:"body,omitempty"`
	CTA         *CTA   `json:"cta,omitempty"`
	Hat         bool   `json:"hat,omitempty"`
	ProductSlug string `json:"product_slug,omitempty"`
	Image       string `json:"image,omitempty"`
	Alt         string `json:"alt,omitempty"`
	Focus       string `json:"focus,omitempty"` // CSS object-position, "x% y%"
	Caption     string `json:"caption,omitempty"`
	Align       string `json:"align,omitempty"`
	// Layout, Count and ViewAll are a products section's choices: grid or list, how many pieces (0 for the
	// store's default) and the words of the link to the shop page (empty for the store's default).
	Layout  string `json:"layout,omitempty"`
	Count   int    `json:"count,omitempty"`
	ViewAll string `json:"view_all,omitempty"`
	// ButtonLabel is the words of a featured or signup section's button; empty leaves the store's own.
	ButtonLabel string `json:"button_label,omitempty"`
	// Offers asks for offers too on a signup section, with a box never ticked for the shopper (step 15g);
	// OffersLabel is the box's words, empty for the store's own.
	Offers      bool   `json:"offers,omitempty"`
	OffersLabel string `json:"offers_label,omitempty"`
	// Updated is the day a document section was last changed, YYYY-MM-DD (S11a).
	Updated string `json:"updated,omitempty"`
}

// SEO is a page's own title and description.
type SEO struct {
	Title       string `json:"title"`
	Description string `json:"description"`
}

// Page is a content page, shown at /pages/{slug}.
type Page struct {
	ID       string    `json:"id"`
	Slug     string    `json:"slug"`
	Title    string    `json:"title"`
	SEO      SEO       `json:"seo"`
	Sections []Section `json:"sections"`
	Story    *Story    `json:"story,omitempty"`
}

// Story is a page's place on the Journal (R5): present only when it can show there.
type Story struct {
	// Side is whose Journal it is in, men or women; empty is both.
	Side    string `json:"side,omitempty"`
	Date    string `json:"date"` // YYYY-MM-DD
	Excerpt string `json:"excerpt"`
	Image   string `json:"image"`
	Alt     string `json:"alt"`
	Focus   string `json:"focus"` // CSS object-position, "x% y%"
}

// Home is the home page's sections.
type Home struct {
	Sections []Section `json:"sections"`
}

// Doc is the pages the shopper can see: hidden pages and sections are already gone.
type Doc struct {
	Home Home
	// Women is the front page of the women's side.
	Women Home
	List  []Page
}

// sectionDoor is the way to the women's side, on his front page only.
const sectionDoor = "door"

var (
	slugRe = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	dayRe  = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`)
)

// rawSection is a section as published, with every field Mission Control may send.
type rawSection struct {
	Section
	Hidden bool `json:"hidden"`
	// Focus is the point of a photo that stays in frame, in percent, as Mission Control keeps it. It shadows
	// Section.Focus, which the store sends on as a CSS position.
	Focus *struct {
		X int `json:"x"`
		Y int `json:"y"`
	} `json:"focus"`
}

// focusCSS turns Mission Control's focus point into a CSS position, the middle when it is missing or out of range.
func focusCSS(s rawSection) string {
	if s.Focus == nil || s.Focus.X < 0 || s.Focus.X > 100 || s.Focus.Y < 0 || s.Focus.Y > 100 {
		return "50% 50%"
	}
	return fmt.Sprintf("%d%% %d%%", s.Focus.X, s.Focus.Y)
}

type rawDoc struct {
	Home struct {
		Sections []json.RawMessage `json:"sections"`
	} `json:"home"`
	Women struct {
		Sections []json.RawMessage `json:"sections"`
	} `json:"women"`
	List []json.RawMessage `json:"list"`
}

// Decode reads the raw pages document. Anything missing, broken or unknown is left out; the result is always
// usable and its lists are never nil. mediaBase is the media host photo images must come from.
func Decode(raw []byte, mediaBase string) Doc {
	out := Doc{Home: Home{Sections: []Section{}}, Women: Home{Sections: []Section{}}, List: []Page{}}
	var d rawDoc
	if len(raw) == 0 || json.Unmarshal(raw, &d) != nil {
		// A wrong shape at the top (for example "home":5) loses only what could not be read.
		var loose struct {
			Home  json.RawMessage `json:"home"`
			Women json.RawMessage `json:"women"`
			List  json.RawMessage `json:"list"`
		}
		if len(raw) == 0 || json.Unmarshal(raw, &loose) != nil {
			return out
		}
		_ = json.Unmarshal(loose.Home, &d.Home)
		_ = json.Unmarshal(loose.Women, &d.Women)
		_ = json.Unmarshal(loose.List, &d.List)
	}
	out.Home.Sections = cleanSections(d.Home.Sections, mediaBase)
	out.Women.Sections = cleanSections(d.Women.Sections, mediaBase)
	seen := map[string]bool{}
	for _, item := range d.List {
		var p struct {
			Page
			Hidden   bool              `json:"hidden"`
			Sections []json.RawMessage `json:"sections"`
			Story    json.RawMessage   `json:"story"`
		}
		if json.Unmarshal(item, &p) != nil || p.Hidden || !slugRe.MatchString(p.Slug) || seen[p.Slug] || strings.TrimSpace(p.Title) == "" {
			continue
		}
		seen[p.Slug] = true
		page := p.Page
		page.Sections = cleanSections(p.Sections, mediaBase)
		page.Story = cleanStory(p.Story, mediaBase)
		out.List = append(out.List, page)
	}
	return out
}

// cleanStory reads a page's Journal part, or nil when it is switched off or has no real day or cover: the page then
// stays on the store without being a story.
func cleanStory(raw json.RawMessage, mediaBase string) *Story {
	var s struct {
		On      bool       `json:"on"`
		Side    string     `json:"side"`
		Date    string     `json:"date"`
		Excerpt string     `json:"excerpt"`
		Cover   rawSection `json:"cover"`
	}
	if len(raw) == 0 || json.Unmarshal(raw, &s) != nil || !s.On || !validDay(s.Date) || !mediaImage(s.Cover.Image, mediaBase) {
		return nil
	}
	out := &Story{Date: s.Date, Excerpt: strings.TrimSpace(s.Excerpt), Image: s.Cover.Image, Alt: s.Cover.Alt, Focus: focusCSS(s.Cover)}
	if utf8.RuneCountInString(out.Excerpt) > maxExcerpt {
		out.Excerpt = ""
	}
	if s.Side == "men" || s.Side == "women" {
		out.Side = s.Side
	}
	return out
}

func cleanSections(items []json.RawMessage, mediaBase string) []Section {
	out := []Section{}
	for _, item := range items {
		var s rawSection
		if json.Unmarshal(item, &s) != nil || s.Hidden {
			continue
		}
		s.Section.Focus = focusCSS(s)
		if clean, ok := cleanSection(s.Section, mediaBase); ok {
			out = append(out, clean)
		}
	}
	return out
}

// cleanSection keeps only the fields its type uses. It reports false for an unknown type or a missing required field.
func cleanSection(s Section, mediaBase string) (Section, bool) {
	out := Section{ID: s.ID, Type: s.Type}
	switch s.Type {
	case "hero":
		if strings.TrimSpace(s.Headline) == "" {
			return out, false
		}
		out.Eyebrow, out.Headline, out.Body, out.Hat = s.Eyebrow, s.Headline, s.Body, s.Hat
		out.CTA = cleanCTA(s.CTA)
	case "band", "trending":
	case "featured":
		if !slugRe.MatchString(s.ProductSlug) {
			return out, false
		}
		out.ProductSlug = s.ProductSlug
		out.ButtonLabel = buttonWords(s.ButtonLabel)
	case "products":
		// The products themselves are the live ones; Mission Control chooses how they show.
		out.Heading = s.Heading
		if s.Layout == "grid" || s.Layout == "list" {
			out.Layout = s.Layout
		}
		if s.Count >= 1 && s.Count <= maxShowCount {
			out.Count = s.Count
		}
		out.ViewAll = buttonWords(s.ViewAll)
	case "lookbook":
		// A heading only: the section loads the visible looks.
		out.Heading = s.Heading
	case sectionDoor:
		// It always leads to the women's side, so it needs no address. A door with no heading and no photo is nothing.
		if strings.TrimSpace(s.Heading) == "" && !mediaImage(s.Image, mediaBase) {
			return out, false
		}
		out.Eyebrow, out.Heading, out.ButtonLabel = s.Eyebrow, s.Heading, buttonWords(s.ButtonLabel)
		if mediaImage(s.Image, mediaBase) {
			out.Image, out.Alt, out.Focus = s.Image, s.Alt, s.Focus
		}
	case "journal":
		// Her front page's stories: a heading and the link's words; the newest stories are the store's own list.
		out.Heading = s.Heading
		out.ViewAll = buttonWords(s.ViewAll)
	case "tiles":
		// The heading and the shop page link's words: the tiles themselves are the categories on the store.
		out.Heading = s.Heading
		out.ViewAll = buttonWords(s.ViewAll)
	case "signup":
		// Notify me for every new batch. Empty words fall back to the store's Notify me words.
		out.Heading, out.Body = s.Heading, s.Body
		out.ButtonLabel = buttonWords(s.ButtonLabel)
		if out.Offers = s.Offers; out.Offers {
			if v := strings.TrimSpace(s.OffersLabel); utf8.RuneCountInString(v) <= maxOffersBox {
				out.OffersLabel = v
			}
		}
	case "photo":
		if !mediaImage(s.Image, mediaBase) {
			return out, false
		}
		out.Image, out.Alt, out.Focus, out.Caption = s.Image, s.Alt, s.Focus, s.Caption
	case "text":
		if strings.TrimSpace(s.Body) == "" {
			return out, false
		}
		out.Eyebrow, out.Heading, out.Body, out.Align = s.Eyebrow, s.Heading, s.Body, s.Align
		out.CTA = cleanCTA(s.CTA)
	case "person":
		// One person, such as a partner on the About page: the name is needed, the role, a few words in Markdown
		// and a portrait are not. A portrait that is not from our media host is dropped and the person stays: the
		// store shows their initials instead.
		if strings.TrimSpace(s.Heading) == "" {
			return out, false
		}
		out.Heading, out.Eyebrow, out.Body = s.Heading, s.Eyebrow, s.Body
		if mediaImage(s.Image, mediaBase) {
			out.Image, out.Alt, out.Focus = s.Image, s.Alt, s.Focus
		}
	case "document":
		// A long reading page (privacy, terms): a title, the day it was last changed and Markdown with headings.
		if strings.TrimSpace(s.Body) == "" {
			return out, false
		}
		out.Heading, out.Body = s.Heading, s.Body
		if validDay(s.Updated) {
			out.Updated = s.Updated
		}
	default:
		return out, false
	}
	return out, true
}

// buttonWords keeps a link's or button's plain words when they fit, else none (the store's own words show).
func buttonWords(raw string) string {
	if v := strings.TrimSpace(raw); utf8.RuneCountInString(v) <= maxViewAll {
		return v
	}
	return ""
}

// cleanCTA drops a button with no label or an unsafe link. The section itself stays.
func cleanCTA(c *CTA) *CTA {
	if c == nil || strings.TrimSpace(c.Label) == "" || !safeHref(c.Href) {
		return nil
	}
	clean := *c
	clean.Href = strings.TrimSpace(c.Href)
	return &clean
}

// safeHref is the store's link rule (frontend lib/markdown.ts safeHref): a site path, an https address or a mailto.
func safeHref(h string) bool {
	h = strings.TrimSpace(h)
	// Browsers drop tabs and newlines inside a link, so "/\t/evil.com" would become "//evil.com".
	if strings.IndexFunc(h, func(r rune) bool { return r < 0x20 || r == 0x7f }) >= 0 {
		return false
	}
	switch {
	case strings.HasPrefix(h, "/"):
		return !strings.HasPrefix(h, "//") && !strings.Contains(h, `\`)
	case strings.HasPrefix(strings.ToLower(h), "https://"):
		u, err := url.Parse(h)
		return err == nil && u.Host != ""
	case strings.HasPrefix(strings.ToLower(h), "mailto:"):
		return mailtoRe.MatchString(h)
	}
	return false
}

var mailtoRe = regexp.MustCompile(`(?i)^mailto:[^\s@/?]+@[^\s@/?]+$`)

// mediaImage allows a picture from the media host, or a /media/ path on the store itself. The picture's scheme must
// match the media host's: https everywhere but a development machine, where the media host may be plain http.
func mediaImage(img, mediaBase string) bool {
	if strings.ContainsAny(img, "\\ \t\r\n") {
		return false
	}
	if strings.HasPrefix(img, "/media/") {
		return !strings.Contains(img, "..")
	}
	base, err := url.Parse(mediaBase)
	if mediaBase == "" || err != nil || (base.Scheme != "https" && base.Scheme != "http") || base.Host == "" {
		return false
	}
	u, err := url.Parse(img)
	return err == nil && u.Scheme == base.Scheme && u.User == nil && strings.EqualFold(u.Host, base.Host)
}

// validDay says whether a text is a real calendar day written YYYY-MM-DD: 2026-02-31 has the shape but is not a day.
func validDay(s string) bool {
	if !dayRe.MatchString(s) {
		return false
	}
	_, err := time.Parse("2006-01-02", s)
	return err == nil
}
