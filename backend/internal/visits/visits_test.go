package visits

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
)

const (
	phoneUA  = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"
	laptopUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15"
	dayID    = "d_0123456789abcdef"
	visitor  = "v_0123456789abcdef"
)

func TestDeviceOf(t *testing.T) {
	cases := map[string]string{
		phoneUA: DevicePhone,
		"Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari":                 DeviceTablet,
		"Mozilla/5.0 (Linux; Android 13; SM-X700) Safari/537.36":               DeviceTablet,
		"Mozilla/5.0 (Linux; Android 13; Pixel 7) Mobile Safari/537.36":        DevicePhone,
		"Mozilla/5.0 (Linux; Android 12; SM-T500) Tablet Mobile Safari/537.36": DeviceTablet,
		laptopUA: DeviceComputer,
		"":       DeviceComputer,
	}
	for ua, want := range cases {
		if got := DeviceOf(ua); got != want {
			t.Errorf("DeviceOf(%q) = %s, want %s", ua, got, want)
		}
	}
}

func TestIsBot(t *testing.T) {
	cases := map[string]bool{
		"": true, "  ": true, "Googlebot/2.1": true, "Mozilla/5.0 HeadlessChrome/120": true, "Chrome-Lighthouse": true,
		"Pingdom.com_bot": true, "UptimeRobot/2.0": true, "Yahoo! Slurp": true, "Some Spider": true, "web crawler": true,
		phoneUA: false, laptopUA: false,
	}
	for ua, want := range cases {
		if got := IsBot(ua); got != want {
			t.Errorf("IsBot(%q) = %v, want %v", ua, got, want)
		}
	}
}

func TestOriginOf(t *testing.T) {
	own := []string{"norave.in"}
	cases := []struct {
		name, landing, referrer, ua string
		want                        Origin
	}{
		{"utm wins over referrer", "/p?utm_source=Instagram&utm_medium=reel&utm_campaign=launch&utm_content=a&utm_term=b", "https://google.com/", "",
			Origin{Source: "instagram", Medium: "reel", Campaign: "launch", Content: "a", Term: "b", ReferrerHost: "google.com"}},
		{"instagram l.", "/", "https://l.instagram.com/", "", Origin{Source: "instagram", ReferrerHost: "l.instagram.com"}},
		{"instagram", "/", "https://www.instagram.com/x", "", Origin{Source: "instagram", ReferrerHost: "instagram.com"}},
		{"wa.me", "/", "https://wa.me/", "", Origin{Source: "whatsapp", ReferrerHost: "wa.me"}},
		{"whatsapp", "/", "https://api.whatsapp.com/", "", Origin{Source: "whatsapp", ReferrerHost: "api.whatsapp.com"}},
		{"google in", "/", "https://www.google.co.in/", "", Origin{Source: "google", ReferrerHost: "google.co.in"}},
		{"google com", "/", "https://google.com/", "", Origin{Source: "google", ReferrerHost: "google.com"}},
		{"facebook m.", "/", "https://m.facebook.com/", "", Origin{Source: "facebook", ReferrerHost: "m.facebook.com"}},
		{"facebook l.", "/", "https://l.facebook.com/", "", Origin{Source: "facebook", ReferrerHost: "l.facebook.com"}},
		{"fb.me", "/", "https://fb.me/", "", Origin{Source: "facebook", ReferrerHost: "fb.me"}},
		{"other", "/", "https://blog.example.org/post", "", Origin{Source: "other", ReferrerHost: "blog.example.org"}},
		{"not google", "/", "https://notgoogle.com/", "", Origin{Source: "other", ReferrerHost: "notgoogle.com"}},
		{"empty is direct", "/", "", laptopUA, Origin{Source: "direct"}},
		{"own host is direct", "/", "https://www.norave.in/products", laptopUA, Origin{Source: "direct"}},
		{"own sub host", "/", "https://shop.norave.in/", laptopUA, Origin{Source: "direct"}},
		{"instagram browser", "/", "", "Mozilla/5.0 Instagram 300.0 Android", Origin{Source: "instagram"}},
		{"facebook app FBAN", "/", "", "Mozilla/5.0 [FBAN/FBIOS;FBAV/400]", Origin{Source: "facebook"}},
		{"facebook app FBAV", "/", "", "Mozilla/5.0 FBAV/400", Origin{Source: "facebook"}},
		{"referrer beats app", "/", "https://wa.me/", "Instagram", Origin{Source: "whatsapp", ReferrerHost: "wa.me"}},
		{"bad referrer", "/", "::::", laptopUA, Origin{Source: "direct"}},
		// Phase 2: AI assistants are one source, the assistant its medium; Gemini is never Google search.
		{"chatgpt link tag", "/p?utm_source=chatgpt.com", "", laptopUA, Origin{Source: "ai", Medium: "chatgpt"}},
		{"chatgpt referrer", "/", "https://chatgpt.com/", laptopUA, Origin{Source: "ai", Medium: "chatgpt", ReferrerHost: "chatgpt.com"}},
		{"perplexity", "/", "https://www.perplexity.ai/search", laptopUA, Origin{Source: "ai", Medium: "perplexity", ReferrerHost: "perplexity.ai"}},
		{"claude", "/", "https://claude.ai/chat/x", laptopUA, Origin{Source: "ai", Medium: "claude", ReferrerHost: "claude.ai"}},
		{"gemini before google", "/", "https://gemini.google.com/app", laptopUA, Origin{Source: "ai", Medium: "gemini", ReferrerHost: "gemini.google.com"}},
		{"copilot", "/", "https://copilot.microsoft.com/", laptopUA, Origin{Source: "ai", Medium: "copilot", ReferrerHost: "copilot.microsoft.com"}},
		{"assistant wins over a link medium", "/p?utm_source=claude.ai&utm_medium=referral", "", laptopUA, Origin{Source: "ai", Medium: "claude"}},
		{"plain assistant tag", "/p?utm_source=perplexity", "", laptopUA, Origin{Source: "ai", Medium: "perplexity"}},
		// R8a: the other search engines and Pinterest by name. Only Yahoo's search pages count, not its mail or news.
		{"bing", "/", "https://www.bing.com/search?q=x", laptopUA, Origin{Source: "bing", ReferrerHost: "bing.com"}},
		{"bing by country", "/", "https://cn.bing.com/", laptopUA, Origin{Source: "bing", ReferrerHost: "cn.bing.com"}},
		{"copilot tag is not bing", "/p?utm_source=copilot", "https://www.bing.com/", laptopUA, Origin{Source: "ai", Medium: "copilot", ReferrerHost: "bing.com"}},
		{"duckduckgo", "/", "https://duckduckgo.com/", laptopUA, Origin{Source: "duckduckgo", ReferrerHost: "duckduckgo.com"}},
		{"yahoo search", "/", "https://in.search.yahoo.com/", laptopUA, Origin{Source: "yahoo", ReferrerHost: "in.search.yahoo.com"}},
		{"yahoo mail is another site", "/", "https://mail.yahoo.com/", laptopUA, Origin{Source: "other", ReferrerHost: "mail.yahoo.com"}},
		{"pinterest", "/", "https://www.pinterest.com/", laptopUA, Origin{Source: "pinterest", ReferrerHost: "pinterest.com"}},
		{"pinterest by country", "/", "https://in.pinterest.com/pin/1", laptopUA, Origin{Source: "pinterest", ReferrerHost: "in.pinterest.com"}},
		{"pinterest country domain", "/", "https://www.pinterest.co.uk/", laptopUA, Origin{Source: "pinterest", ReferrerHost: "pinterest.co.uk"}},
		{"pin.it", "/", "https://pin.it/abc", laptopUA, Origin{Source: "pinterest", ReferrerHost: "pin.it"}},
		{"pinterest android app", "/", "android-app://com.pinterest/", phoneUA, Origin{Source: "pinterest", ReferrerHost: "com.pinterest"}},
		{"pinterest browser", "/", "", "Mozilla/5.0 (iPhone) [Pinterest/iOS]", Origin{Source: "pinterest"}},
		{"google android app", "/", "android-app://com.google.android.googlequicksearchbox/", phoneUA, Origin{Source: "google", ReferrerHost: "com.google.android.googlequicksearchbox"}},
		{"not pinterest", "/", "https://notpinterest.com/", laptopUA, Origin{Source: "other", ReferrerHost: "notpinterest.com"}},
		{"not a pinterest address", "/", "https://pinterest.spam-site.io/", laptopUA, Origin{Source: "other", ReferrerHost: "pinterest.spam-site.io"}},
		{"pinterest com.mx", "/", "https://www.pinterest.com.mx/", laptopUA, Origin{Source: "pinterest", ReferrerHost: "pinterest.com.mx"}},
		{"not bing", "/", "https://notbing.com/", laptopUA, Origin{Source: "other", ReferrerHost: "notbing.com"}},
		{"google search stays google", "/", "https://www.google.com/search", laptopUA, Origin{Source: "google", ReferrerHost: "google.com"}},
	}
	for _, c := range cases {
		q := url.Values{}
		if i := strings.IndexByte(c.landing, '?'); i >= 0 {
			q, _ = url.ParseQuery(c.landing[i+1:])
		}
		if got := OriginOf(q, c.referrer, c.ua, own); got != c.want {
			t.Errorf("%s: got %+v, want %+v", c.name, got, c.want)
		}
	}
}

func TestCleanEvents(t *testing.T) {
	now := time.Date(2026, 11, 15, 7, 30, 0, 0, time.UTC)
	long := strings.Repeat("x", 200)
	raw := []RawEvent{
		{Name: "page_view", Path: "/a?x=1#y", At: "2026-11-15T07:21:00.000Z"},
		{Name: "bogus", Path: "/a"},
		{Name: "page_view", Path: "a"},
		{Name: "page_view", Path: "//evil.com"},
		{Name: "product_view", Path: "/p", At: "garbage", Props: map[string]any{"slug": "  " + long + "  ", "extra": "no"}},
		{Name: "page_leave", Path: "/p", At: "2026-11-15T05:00:00Z", Props: map[string]any{"ms": 4000.0, "depth": 101.0}},
		{Name: "page_leave", Path: "/p", At: "2026-11-15T07:40:00Z", Props: map[string]any{"ms": 12.5, "depth": 100.0}},
		{Name: "page_leave", Path: "/p", At: "2026-11-15T07:34:00Z", Props: map[string]any{"ms": 3600001.0}},
		{Name: "filter", Path: "/c", Props: map[string]any{"slug": "hats", "size": long, "colour": 5.0, "available": true, "offers": true, "min_price": 1500.0, "discount": 91.0}},
		{Name: "search", Path: "/s", Props: map[string]any{"q": long, "results": 3.0}},
		{Name: "notice", Path: "/", Props: map[string]any{"choice": "all"}},
		{Name: "notice", Path: "/", Props: map[string]any{"choice": "none"}},
		{Name: "link_out", Path: "/", Props: map[string]any{"host": "a\x00b.com"}},
		{Name: "shop_view", Path: "/shop", Props: map[string]any{"slug": "x"}},
		{Name: "load_more", Path: "/shop", Props: map[string]any{"slug": "shop", "shown": 48.0}},
		{Name: "tile_open", Path: "/", Props: map[string]any{"slug": "hats"}},
		{Name: "lights", Path: "/shop", Props: map[string]any{"on": false}},
		{Name: "midnight", Path: "/", Props: map[string]any{"step": "skipped"}},
		{Name: "midnight", Path: "/", Props: map[string]any{"step": "other"}},
	}
	got := CleanEvents(raw, now)
	type want struct {
		name, path, props string
		at                time.Time
	}
	wants := []want{
		{"page_view", "/a", `{}`, time.Date(2026, 11, 15, 7, 21, 0, 0, time.UTC)},
		{"product_view", "/p", `{"slug":"` + strings.Repeat("x", 120) + `"}`, now},
		{"page_leave", "/p", `{"ms":4000}`, now},                                   // too old: now. depth 101 dropped
		{"page_leave", "/p", `{"depth":100}`, now},                                 // too far ahead: now. ms 12.5 not an int
		{"page_leave", "/p", `{}`, time.Date(2026, 11, 15, 7, 34, 0, 0, time.UTC)}, // five minutes ahead is allowed, ms too big
		{"filter", "/c", `{"available":true,"min_price":1500,"offers":true,"size":"` + strings.Repeat("x", 60) + `","slug":"hats"}`, now},
		{"search", "/s", `{"q":"` + strings.Repeat("x", 60) + `","results":3}`, now},
		{"notice", "/", `{"choice":"all"}`, now},
		{"notice", "/", `{}`, now},
		{"link_out", "/", `{"host":"ab.com"}`, now},
		{"shop_view", "/shop", `{}`, now},
		{"load_more", "/shop", `{"shown":48,"slug":"shop"}`, now},
		{"tile_open", "/", `{"slug":"hats"}`, now},
		{"lights", "/shop", `{"on":false}`, now},
		{"midnight", "/", `{"step":"skipped"}`, now},
		{"midnight", "/", `{}`, now},
	}
	if len(got) != len(wants) {
		t.Fatalf("kept %d events, want %d: %+v", len(got), len(wants), got)
	}
	for i, w := range wants {
		g := got[i]
		if g.Name != w.name || g.Path != w.path || string(g.Props) != w.props || !g.At.Equal(w.at) {
			t.Errorf("event %d = %s %s %s %v, want %s %s %s %v", i, g.Name, g.Path, g.Props, g.At, w.name, w.path, w.props, w.at)
		}
	}
	if long := CleanEvents([]RawEvent{{Name: "page_view", Path: "/" + strings.Repeat("a", 400)}}, now); len(long[0].Path) != 300 {
		t.Errorf("path length = %d, want 300", len(long[0].Path))
	}
}

func TestTeamSignature(t *testing.T) {
	key := "secret-key-for-test"
	sig := TeamSig(key, "Harman phone")
	cases := []struct {
		name, key, label, sig string
		want                  bool
	}{
		{"valid", key, "Harman phone", sig, true},
		{"wrong key", "other", "Harman phone", sig, false},
		{"wrong label", key, "Akash", sig, false},
		{"no key", "", "Harman phone", sig, false},
		{"empty sig", key, "Harman phone", "", false},
		{"bad label chars", key, "bad.label", TeamSig(key, "bad.label"), false},
		{"empty label", key, "", TeamSig(key, ""), false},
		{"label too long", key, strings.Repeat("a", 41), TeamSig(key, strings.Repeat("a", 41)), false},
	}
	for _, c := range cases {
		if got := ValidTeam(c.key, c.label, c.sig); got != c.want {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
	if !ValidTeamValue(key, "Harman phone."+sig) || ValidTeamValue(key, "Harman phone") || ValidTeamValue(key, "a.b.c") {
		t.Error("team cookie value check is wrong")
	}
}

// ---- fakes ----

type fakeVisit struct {
	side    string // the last batch's
	ex      ExistingVisit
	visitor string
	pages   int
	lastAt  time.Time
	last    string
}

type fakeStore struct {
	visits  map[string]*fakeVisit
	created []NewVisit
	events  []Event
	fail    error
	nextID  int
}

func newFakeStore() *fakeStore { return &fakeStore{visits: map[string]*fakeVisit{}} }

func (f *fakeStore) InTx(_ context.Context, fn func(Tx) error) error {
	if f.fail != nil {
		return f.fail
	}
	return fn(f)
}
func (f *fakeStore) FindVisit(_ context.Context, id string) (ExistingVisit, bool, error) {
	v, ok := f.visits[id]
	if !ok {
		return ExistingVisit{}, false, nil
	}
	return v.ex, true, nil
}
func (f *fakeStore) HasEarlierVisit(_ context.Context, vis string) (bool, error) {
	for _, v := range f.visits {
		if v.visitor == vis {
			return true, nil
		}
	}
	return false, nil
}
func (f *fakeStore) InsertVisit(_ context.Context, v NewVisit) (string, error) {
	f.nextID++
	id := "00000000-0000-7000-8000-00000000001" + string(rune('0'+f.nextID))
	f.visits[id] = &fakeVisit{ex: ExistingVisit{DayID: v.DayID, LastAt: v.StartedAt}, visitor: v.VisitorID}
	f.created = append(f.created, v)
	return id, nil
}
func (f *fakeStore) InsertEvent(_ context.Context, _ string, e Event) error {
	f.events = append(f.events, e)
	return nil
}
func (f *fakeStore) TouchVisit(_ context.Context, id string, t Touch) error {
	v := f.visits[id]
	v.pages += t.Pages
	v.lastAt = t.LastAt
	v.side = t.Side
	if t.LastPath != "" {
		v.last = t.LastPath
	}
	return nil
}

type fakeSecrets struct {
	val string
	err error
}

func (f fakeSecrets) Get(context.Context, string) (string, error) { return f.val, f.err }

var clock = time.Date(2026, 11, 15, 7, 30, 0, 0, time.UTC)

func rig(secrets SecretReader) (*Service, *fakeStore) {
	st := newFakeStore()
	return &Service{Store: st, Secrets: secrets, OwnHosts: []string{"norave.in"}, Now: func() time.Time { return clock }}, st
}

func batch(v VisitInfo, names ...string) Request {
	r := Request{Visit: v}
	for _, n := range names {
		r.Events = append(r.Events, RawEvent{Name: n, Path: "/" + n, At: clock.Format(time.RFC3339)})
	}
	return r
}

func baseVisit() VisitInfo {
	return VisitInfo{Day: dayID, UserAgent: phoneUA, Landing: "/products/x?utm_source=Instagram&utm_medium=reel", Referrer: "https://l.instagram.com/", City: " Jaipur ", Region: "RJ"}
}

func TestRecordNewVisit(t *testing.T) {
	svc, st := rig(nil)
	id, status, err := svc.Record(context.Background(), batch(baseVisit(), "page_view", "product_view", "page_view"))
	if err != nil || status != Counted || id == "" {
		t.Fatalf("got %q %v %v", id, status, err)
	}
	if len(st.created) != 1 || len(st.events) != 3 {
		t.Fatalf("created %d visits, %d events", len(st.created), len(st.events))
	}
	nv := st.created[0]
	if nv.LandingPath != "/products/x" || nv.Origin.Source != "instagram" || nv.Origin.Medium != "reel" || nv.Device != DevicePhone ||
		nv.City != "Jaipur" || nv.VisitorID != "" || nv.Consent {
		t.Errorf("new visit = %+v", nv)
	}
	if v := st.visits[id]; v.pages != 2 || v.last != "/page_view" {
		t.Errorf("visit after batch = %+v", v)
	}
}

func TestVisitJoinRule(t *testing.T) {
	existing := "00000000-0000-7000-8000-000000000001"
	cases := []struct {
		name       string
		lastAt     time.Time
		day, reqID string
		join       bool
	}{
		{"recent, same day", clock.Add(-29 * time.Minute), dayID, existing, true},
		{"exactly 30 minutes", clock.Add(-30 * time.Minute), dayID, existing, true},
		{"too old", clock.Add(-31 * time.Minute), dayID, existing, false},
		{"day changed", clock.Add(-time.Minute), "d_other_0123456789", existing, false},
		{"unknown id", clock.Add(-time.Minute), dayID, "00000000-0000-7000-8000-0000000000ff", false},
		{"malformed id", clock.Add(-time.Minute), dayID, "not-a-uuid", false},
		{"no id", clock.Add(-time.Minute), dayID, "", false},
	}
	for _, c := range cases {
		svc, st := rig(nil)
		st.visits[existing] = &fakeVisit{ex: ExistingVisit{DayID: dayID, LastAt: c.lastAt}}
		v := baseVisit()
		v.ID, v.Day = c.reqID, c.day
		if c.day != dayID { // the stored visit belongs to dayID, the batch brings another
			st.visits[existing].ex.DayID = dayID
		}
		id, _, err := svc.Record(context.Background(), batch(v, "page_view"))
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if joined := id == existing; joined != c.join {
			t.Errorf("%s: joined = %v, want %v", c.name, joined, c.join)
		}
		if c.join && len(st.created) != 0 || !c.join && len(st.created) != 1 {
			t.Errorf("%s: created %d visits", c.name, len(st.created))
		}
	}
}

func TestConsentAndReturning(t *testing.T) {
	svc, st := rig(nil)
	st.visits["00000000-0000-7000-8000-000000000009"] = &fakeVisit{visitor: visitor}
	cases := []struct {
		name          string
		consent       bool
		visitor       string
		wantID        string
		wantReturning bool
	}{
		{"consent and earlier visit", true, visitor, visitor, true},
		{"consent, new visitor", true, "v_aaaaaaaaaaaaaaaa", "v_aaaaaaaaaaaaaaaa", false},
		{"no consent keeps no number", false, visitor, "", false},
		{"consent but bad number", true, "short", "", false},
	}
	for _, c := range cases {
		before := len(st.created)
		v := baseVisit()
		v.Consent, v.Visitor = c.consent, c.visitor
		if _, _, err := svc.Record(context.Background(), batch(v, "page_view")); err != nil {
			t.Fatal(err)
		}
		nv := st.created[before]
		if nv.VisitorID != c.wantID || nv.ReturningVisitor != c.wantReturning || nv.Consent != c.consent {
			t.Errorf("%s: %+v", c.name, nv)
		}
	}
}

func TestBotsAndTeamDevices(t *testing.T) {
	key := "team-key-for-tests"
	good := "Harman phone." + TeamSig(key, "Harman phone")
	cases := []struct {
		name    string
		ua      string
		team    string
		secrets SecretReader
		ignored bool
	}{
		{"bot", "Googlebot/2.1", "", nil, true},
		{"empty agent", "", "", nil, true},
		{"team device", phoneUA, good, fakeSecrets{val: key}, true},
		{"team value forged", phoneUA, "Harman phone." + TeamSig("wrong", "Harman phone"), fakeSecrets{val: key}, false},
		{"no key set", phoneUA, good, fakeSecrets{err: storesecrets.ErrNotSet}, false},
		{"key unreadable counts", phoneUA, good, fakeSecrets{err: errors.New("db down")}, false},
		{"no reader", phoneUA, good, nil, false},
		{"normal visitor", phoneUA, "", fakeSecrets{val: key}, false},
	}
	for _, c := range cases {
		svc, st := rig(c.secrets)
		v := baseVisit()
		v.UserAgent, v.Team = c.ua, c.team
		id, status, err := svc.Record(context.Background(), batch(v, "page_view"))
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if (status == Ignored) != c.ignored {
			t.Errorf("%s: status %v", c.name, status)
		}
		if c.ignored && (id != "" || len(st.created) != 0 || len(st.events) != 0) {
			t.Errorf("%s: something was saved", c.name)
		}
		if !c.ignored && len(st.created) != 1 {
			t.Errorf("%s: nothing was saved", c.name)
		}
	}
}

func TestRecordStoreFailure(t *testing.T) {
	svc, st := rig(nil)
	st.fail = errors.New("boom")
	if _, _, err := svc.Record(context.Background(), batch(baseVisit(), "page_view")); err == nil {
		t.Error("want an error")
	}
}

// ---- handler ----

func serve(svc *Service, method, path, body string) *httptest.ResponseRecorder {
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) { Routes(r, &Handler{Service: svc}) })
	req := httptest.NewRequest(method, "/v1"+path, strings.NewReader(body))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	return rec
}

func eventsBody(ua, team string, events int) string {
	evs := make([]string, events)
	for i := range evs {
		evs[i] = `{"name":"page_view","path":"/","at":"2026-11-15T07:29:00Z","props":{}}`
	}
	return `{"visit":{"id":"","visitor":"","day":"` + dayID + `","consent":false,"landing":"/","referrer":"","user_agent":"` + ua +
		`","city":"","region":"","team":"` + team + `"},"events":[` + strings.Join(evs, ",") + `]}`
}

func TestEventsHandler(t *testing.T) {
	key := "team-key-for-tests"
	team := "Akash." + TeamSig(key, "Akash")
	cases := []struct {
		name, body string
		status     int
		code       string
		visitSet   bool
	}{
		{"counted", eventsBody(phoneUA, "", 1), 200, "", true},
		{"bot", eventsBody("Googlebot", "", 1), 202, "", false},
		{"team device", eventsBody(phoneUA, team, 1), 202, "", false},
		{"50 events", eventsBody(phoneUA, "", 50), 200, "", true},
		{"51 events", eventsBody(phoneUA, "", 51), 400, "TOO_MANY_EVENTS", false},
		{"unknown field", `{"visit":{"day":"` + dayID + `"},"events":[],"extra":1}`, 400, "BAD_JSON", false},
		{"not json", `nope`, 400, "BAD_JSON", false},
		{"empty", ``, 400, "BODY_REQUIRED", false},
		{"no day", `{"visit":{"user_agent":"x"},"events":[]}`, 400, "VALIDATION", false},
		{"too large", `{"visit":{"day":"` + dayID + `","landing":"` + strings.Repeat("a", 17000) + `"},"events":[]}`, 413, "BODY_TOO_LARGE", false},
	}
	for _, c := range cases {
		svc, _ := rig(fakeSecrets{val: key})
		rec := serve(svc, http.MethodPost, "/events", c.body)
		if rec.Code != c.status {
			t.Errorf("%s: status %d, want %d (%s)", c.name, rec.Code, c.status, rec.Body)
			continue
		}
		var out struct {
			Visit *string `json:"visit"`
			Error struct {
				Code string `json:"code"`
			} `json:"error"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Errorf("%s: %v", c.name, err)
			continue
		}
		if out.Error.Code != c.code {
			t.Errorf("%s: code %q, want %q", c.name, out.Error.Code, c.code)
		}
		if c.status == 200 || c.status == 202 {
			if out.Visit == nil || (*out.Visit != "") != c.visitSet {
				t.Errorf("%s: visit = %v", c.name, out.Visit)
			}
		}
	}
}

func TestTeamCheckHandler(t *testing.T) {
	key := "team-key-for-tests"
	ok := `{"label":"Akash","sig":"` + TeamSig(key, "Akash") + `"}`
	cases := []struct {
		name    string
		secrets SecretReader
		body    string
		status  int
		code    string
	}{
		{"valid", fakeSecrets{val: key}, ok, 204, ""},
		{"wrong sig", fakeSecrets{val: key}, `{"label":"Akash","sig":"abc"}`, 403, "TEAM_LINK_INVALID"},
		{"wrong key", fakeSecrets{val: "another-key"}, ok, 403, "TEAM_LINK_INVALID"},
		{"key missing", fakeSecrets{err: storesecrets.ErrNotSet}, ok, 503, "TEAM_KEY_MISSING"},
		{"no reader", nil, ok, 503, "TEAM_KEY_MISSING"},
		{"read fails", fakeSecrets{err: errors.New("db down")}, ok, 500, "INTERNAL"},
		{"bad body", fakeSecrets{val: key}, `{"nope":1}`, 400, "BAD_JSON"},
	}
	for _, c := range cases {
		svc, _ := rig(c.secrets)
		rec := serve(svc, http.MethodPost, "/team-devices/check", c.body)
		if rec.Code != c.status {
			t.Errorf("%s: status %d, want %d (%s)", c.name, rec.Code, c.status, rec.Body)
			continue
		}
		if c.code != "" && !strings.Contains(rec.Body.String(), `"`+c.code+`"`) {
			t.Errorf("%s: body %s, want code %s", c.name, rec.Body, c.code)
		}
	}
}

func TestTheSideOfAVisitComesFromItsPagesAndKeepsNoRow(t *testing.T) {
	side := func(v any) RawEvent { return RawEvent{Name: "side", Path: "/", Props: map[string]any{"side": v}} }
	for _, c := range []struct {
		name   string
		events []RawEvent
		want   string
	}{
		{"a page of neither side", nil, ""},
		{"her side", []RawEvent{side("women")}, "women"},
		{"his side twice", []RawEvent{side("men"), side("men")}, "men"},
		{"one and then the other", []RawEvent{side("men"), side("women"), side("men")}, "both"},
		{"a word that is no side", []RawEvent{side("both"), side("kids"), side(3.0), side(nil)}, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			svc, st := rig(nil)
			events := append([]RawEvent{{Name: "page_view", Path: "/"}}, c.events...)
			id, _, err := svc.Record(context.Background(), Request{Visit: VisitInfo{Day: "d_0123456789abcdef", UserAgent: "Mozilla/5.0 (iPhone)"}, Events: events})
			if err != nil {
				t.Fatal(err)
			}
			if v := st.visits[id]; v == nil || v.side != c.want || v.pages != 1 {
				t.Fatalf("visit %+v, want side %q and one page", v, c.want)
			}
			if len(st.events) != 1 {
				t.Fatalf("%d steps kept, want only the page", len(st.events))
			}
		})
	}
}
