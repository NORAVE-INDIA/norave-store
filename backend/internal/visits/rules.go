// Package visits counts visits to the store and what shoppers do on them (step S7c). The store website's own
// server route sends batches of events to POST /v1/events. Nothing personal is kept: no user agent, no address,
// no referrer path. A visitor number exists only when the shopper allowed it in the notice.
package visits

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"net/url"
	"regexp"
	"strings"
	"unicode/utf8"
)

// Device kinds as stored.
const (
	DevicePhone    = "phone"
	DeviceTablet   = "tablet"
	DeviceComputer = "computer"
)

var (
	botPattern     = regexp.MustCompile(`(?i)bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime`)
	googleHost     = regexp.MustCompile(`(^|\.)google\.[a-z.]+$`)
	pinterestHost  = regexp.MustCompile(`(^|\.)pinterest\.((com?\.)?[a-z]{2}|com)$|^com\.pinterest$`) // the last is its Android app
	visitorPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
	dayPattern     = regexp.MustCompile(`^[A-Za-z0-9_.-]{16,80}$`)
	labelPattern   = regexp.MustCompile(`^[A-Za-z0-9 _-]{1,40}$`)
)

// IsBot reports a user agent that is a robot, or missing (real browsers always send one).
func IsBot(userAgent string) bool {
	ua := strings.TrimSpace(userAgent)
	return ua == "" || botPattern.MatchString(ua)
}

// DeviceOf tells phone, tablet or computer from the user agent.
func DeviceOf(userAgent string) string {
	ua := strings.ToLower(userAgent)
	switch {
	case strings.Contains(ua, "ipad"), strings.Contains(ua, "tablet"),
		strings.Contains(ua, "android") && !strings.Contains(ua, "mobile"):
		return DeviceTablet
	case strings.Contains(ua, "mobi"), strings.Contains(ua, "iphone"), strings.Contains(ua, "android"):
		return DevicePhone
	}
	return DeviceComputer
}

// Origin is where a visit came from.
type Origin struct {
	Source, Medium, Campaign, Content, Term, ReferrerHost string
}

// OriginOf works out the source. The landing address's utm_* words win, then the referring site, then the
// browser inside Instagram, Facebook or Pinterest, else direct. ownHosts are the store's own hosts, never a source.
func OriginOf(landingQuery url.Values, referrer, userAgent string, ownHosts []string) Origin {
	host := referrerHost(referrer)
	for _, own := range ownHosts {
		if own != "" && (host == own || strings.HasSuffix(host, "."+own)) {
			host = ""
			break
		}
	}
	o := Origin{ReferrerHost: Clean(host, 255)}
	if src := strings.ToLower(Clean(landingQuery.Get("utm_source"), 60)); src != "" {
		o.Source = src
		o.Medium = Clean(landingQuery.Get("utm_medium"), 100)
		o.Campaign = Clean(landingQuery.Get("utm_campaign"), 100)
		o.Content = Clean(landingQuery.Get("utm_content"), 100)
		o.Term = Clean(landingQuery.Get("utm_term"), 100)
		// ChatGPT adds utm_source=chatgpt.com to its links: AI assistants are one source, the assistant its medium
		// (it wins over a medium on the link, so the assistants can always be told apart).
		if a := aiAssistant(src); a != "" {
			o.Source, o.Medium = SourceAI, a
		}
		return o
	}
	if a := aiAssistant(host); a != "" {
		o.Source, o.Medium = SourceAI, a
		return o
	}
	if host != "" {
		o.Source = sourceOfHost(host)
		return o
	}
	ua := strings.ToLower(userAgent)
	switch {
	case strings.Contains(ua, "instagram"):
		o.Source = "instagram"
	case strings.Contains(ua, "fban"), strings.Contains(ua, "fbav"):
		o.Source = "facebook"
	case strings.Contains(ua, "pinterest"):
		o.Source = "pinterest"
	default:
		o.Source = "direct"
	}
	return o
}

func referrerHost(ref string) string {
	ref = strings.TrimSpace(ref)
	if ref == "" {
		return ""
	}
	u, err := url.Parse(ref)
	if err != nil {
		return ""
	}
	return strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
}

func hostIs(host string, domains ...string) bool {
	for _, d := range domains {
		if host == d || strings.HasSuffix(host, "."+d) {
			return true
		}
	}
	return false
}

// SourceAI is the source of visits sent by an AI assistant (Phase 2): which one is kept as the medium.
const SourceAI = "ai"

// aiAssistant names the AI assistant a site belongs to, or "". It is checked before the general Google rule, so a
// visit from gemini.google.com is never counted as Google search. Clicks from Google's AI Mode and AI Overviews come
// from google.com itself and cannot be told apart from search.
func aiAssistant(host string) string {
	// A link tag may name the assistant plainly (utm_source=perplexity) rather than by its site.
	switch host {
	case "chatgpt", "openai":
		return "chatgpt"
	case "perplexity", "claude", "gemini", "copilot":
		return host
	}
	switch {
	case hostIs(host, "chatgpt.com", "chat.openai.com"):
		return "chatgpt"
	case hostIs(host, "perplexity.ai"):
		return "perplexity"
	case hostIs(host, "claude.ai"):
		return "claude"
	case hostIs(host, "gemini.google.com", "bard.google.com"):
		return "gemini"
	case hostIs(host, "copilot.microsoft.com"):
		return "copilot"
	}
	return ""
}

func sourceOfHost(host string) string {
	switch {
	case hostIs(host, "instagram.com"):
		return "instagram"
	case hostIs(host, "wa.me", "whatsapp.com"):
		return "whatsapp"
	case googleHost.MatchString(host):
		return "google"
	case hostIs(host, "bing.com"):
		return "bing"
	case hostIs(host, "duckduckgo.com"):
		return "duckduckgo"
	case hostIs(host, "search.yahoo.com"): // not Yahoo's mail or news
		return "yahoo"
	case pinterestHost.MatchString(host), hostIs(host, "pin.it"):
		return "pinterest"
	case hostIs(host, "facebook.com", "fb.com", "fb.me"):
		return "facebook"
	}
	return "other"
}

// Clean removes control characters (Postgres refuses a NUL in text), trims, and cuts to max characters.
func Clean(s string, max int) string {
	s = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, s)
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > max {
		s = strings.TrimSpace(string([]rune(s)[:max]))
	}
	return s
}

// ValidVisitor reports a visitor number the database accepts.
func ValidVisitor(s string) bool { return visitorPattern.MatchString(s) }

// ValidDay reports a day number the database accepts.
func ValidDay(s string) bool { return dayPattern.MatchString(s) }

// TeamSig is the signature a Do not count link carries: base64url (no padding) of HMAC-SHA256(key,
// "team-device:" + label). Mission Control makes the same value.
func TeamSig(key, label string) string {
	m := hmac.New(sha256.New, []byte(key))
	m.Write([]byte("team-device:" + label))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

// ValidTeam checks a label and its signature against the key. An empty key means no team devices.
func ValidTeam(key, label, sig string) bool {
	if key == "" || !labelPattern.MatchString(label) || sig == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(TeamSig(key, label)), []byte(sig)) == 1
}

// ValidTeamValue checks the "<label>.<sig>" form carried by the team cookie.
func ValidTeamValue(key, value string) bool {
	label, sig, ok := strings.Cut(value, ".")
	if !ok || strings.Contains(sig, ".") {
		return false
	}
	return ValidTeam(key, label, sig)
}
