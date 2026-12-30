package visits

import (
	"encoding/json"
	"math"
	"strings"
	"time"
)

// MaxEvents is the most events one batch may carry.
const MaxEvents = 50

type propKind int

const (
	kindSlug propKind = iota // text up to 120 characters
	kindText                 // text up to 60 characters
	kindBool
	kindInt
	kindChoice
)

type propRule struct {
	kind    propKind
	max     int      // kindInt, from 0 up to max
	choices []string // kindChoice
}

var (
	slugProp = propRule{kind: kindSlug}
	textProp = propRule{kind: kindText}
	boolProp = propRule{kind: kindBool}
)

func intProp(max int) propRule { return propRule{kind: kindInt, max: max} }

// allowed is the whole list of events the store accepts, with the props each may carry. Anything else is dropped.
var allowed = map[string]map[string]propRule{
	"page_view": {},
	// Which side of the store the page belongs to (H7b). It marks the visit and is never kept as a step of its own.
	"side":            {"side": {kind: kindChoice, choices: []string{"men", "women"}}},
	"page_leave":      {"ms": intProp(3600000), "depth": intProp(100)},
	"product_view":    {"slug": slugProp},
	"collection_view": {"slug": slugProp},
	"shop_view":       {},
	"load_more":       {"slug": slugProp, "shown": intProp(100000)},
	"tile_open":       {"slug": slugProp},
	// offers: only pieces on sale (Phase 19e). The price span in whole rupees, the sell states and the least percent off
	// came with the grouped filters (17 Dec 2026).
	"filter": {"slug": slugProp, "size": textProp, "colour": textProp, "available": boolProp, "offers": boolProp,
		"min_price": intProp(10000000), "max_price": intProp(10000000), "state": textProp, "discount": intProp(90)},
	"sort":            {"slug": slugProp, "sort": textProp},
	"search":          {"q": textProp, "results": intProp(100000)},
	"size_pick":       {"slug": slugProp, "size": textProp, "colour": textProp},
	"size_guide_open": {"slug": slugProp}, // the size chart sheet on a product page (Phase 4)
	"saved_piece":     {"slug": slugProp}, // a signed in shopper saved a piece with the heart (Phase 4)
	"photo_swipe":     {"slug": slugProp, "index": intProp(1000)},
	"look_open":       {"look": textProp, "slug": slugProp},
	"rail_open":       {"slug": slugProp},
	"recent_open":     {"slug": slugProp}, // a piece opened from Recently viewed (U3)
	"pair_open":       {"slug": slugProp}, // a piece opened from Wear it with (U4)
	"link_out":        {"host": textProp},
	"notice":          {"choice": {kind: kindChoice, choices: []string{"all", "day"}}},
	// The Home Screen card (HS6): what happened, on which kind of device. first_open and open are the store running as
	// the app; added is only what the browser or the shopper said.
	"app_card": {"step": {kind: kindChoice, choices: []string{"shown", "steps", "dismissed", "added", "first_open", "open"}},
		"system": {kind: kindChoice, choices: []string{"iphone", "ipad", "android", "mac", "windows", "other"}}},
	// The season (W6): the shopper switched the festive lights on or off, and someone here as the New Year began saw the
	// home window turn to its end or hurried it.
	"lights":   {"on": boolProp},
	"midnight": {"step": {kind: kindChoice, choices: []string{"seen", "skipped"}}},
	// A return or exchange was asked on an order (5b2): which kind and how many pieces, never the order or the piece.
	"return_asked": {"exchange": boolProp, "pieces": intProp(10)},
	// A buyer wrote or changed a review of a piece they kept (Phase 8): the piece, its stars and how it fitted (U5),
	// never the words.
	"review_written": {"slug": slugProp, "stars": intProp(5), "fit": {kind: kindChoice, choices: []string{"small", "true", "large"}}},
}

// RawEvent is one event as the website sends it.
type RawEvent struct {
	Name  string         `json:"name"`
	Path  string         `json:"path"`
	At    string         `json:"at"`
	Props map[string]any `json:"props"`
}

// Event is one cleaned event, ready to store.
type Event struct {
	Name  string
	Path  string
	At    time.Time
	Props json.RawMessage
}

// CleanEvents keeps the events on the allow list with a good path, trims and caps their props, and puts times
// outside "an hour ago to five minutes ahead" at now.
func CleanEvents(raw []RawEvent, now time.Time) []Event {
	out := make([]Event, 0, len(raw))
	for _, r := range raw {
		rules, ok := allowed[r.Name]
		if !ok {
			continue
		}
		path, ok := CleanPath(r.Path)
		if !ok {
			continue
		}
		cleaned := cleanProps(rules, r.Props)
		if r.Name == "search" {
			dropPersonalSearch(cleaned)
		}
		props, err := json.Marshal(cleaned)
		if err != nil {
			continue
		}
		out = append(out, Event{Name: r.Name, Path: path, At: cleanTime(r.At, now), Props: props})
	}
	return out
}

// CleanPath keeps only the pathname: it must start with "/", the query and fragment are dropped, 300 characters at most.
func CleanPath(p string) (string, bool) {
	p = Clean(p, 2000)
	if i := strings.IndexAny(p, "?#"); i >= 0 {
		p = p[:i]
	}
	if !strings.HasPrefix(p, "/") || strings.HasPrefix(p, "//") {
		return "", false
	}
	return Clean(p, 300), true
}

func cleanTime(s string, now time.Time) time.Time {
	t, err := time.Parse(time.RFC3339Nano, strings.TrimSpace(s))
	if err != nil || t.Before(now.Add(-time.Hour)) || t.After(now.Add(5*time.Minute)) {
		return now
	}
	return t.UTC()
}

// dropPersonalSearch removes the search text when it looks like a phone number or an email, so contact details a
// shopper types into the search box are never kept. The event and its result count stay.
func dropPersonalSearch(props map[string]any) {
	if q, _ := props["q"].(string); LooksPersonal(q) {
		delete(props, "q")
	}
}

// LooksPersonal says a search may hold a phone number or an email: an "@", or seven or more digits in one number,
// counting groups of two or more joined by spaces, dashes, dots, brackets or a plus ("+91 98765 43210"). Prices
// with words between them ("between 2000 and 4000") and size lists ("9 10 11") stay.
// shortcut: a range typed as "2000-4000" reads as a number and its words are dropped; fine while price searches say
// "under 3000" or "between".
func LooksPersonal(q string) bool {
	if strings.Contains(q, "@") {
		return true
	}
	run, group := 0, 0 // digits in the joined groups so far, digits in the group being read
	for _, c := range q {
		if c >= '0' && c <= '9' {
			group++
			if run+group >= 7 {
				return true
			}
			continue
		}
		if group > 0 {
			if group >= 2 {
				run += group
			} else {
				run = 0
			}
			group = 0
		}
		if !strings.ContainsRune(" -.()+/", c) {
			run = 0
		}
	}
	return false
}

func cleanProps(rules map[string]propRule, in map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range in {
		rule, ok := rules[k]
		if !ok {
			continue
		}
		switch rule.kind {
		case kindSlug, kindText:
			s, ok := v.(string)
			if !ok {
				continue
			}
			limit := 60
			if rule.kind == kindSlug {
				limit = 120
			}
			if s = Clean(s, limit); s != "" {
				out[k] = s
			}
		case kindBool:
			if b, ok := v.(bool); ok {
				out[k] = b
			}
		case kindInt:
			if f, ok := v.(float64); ok && f == math.Trunc(f) && f >= float64(0) && f <= float64(rule.max) {
				out[k] = int64(f)
			}
		case kindChoice:
			if s, ok := v.(string); ok {
				for _, c := range rule.choices {
					if s == c {
						out[k] = s
					}
				}
			}
		}
	}
	return out
}
