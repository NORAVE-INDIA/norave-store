package messages

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

func at(clock string) time.Time {
	t, err := time.ParseInLocation("2006-01-02 15:04", clock, ist)
	if err != nil {
		panic(err)
	}
	return t
}

func TestQuietHoursAndMorning(t *testing.T) {
	cases := []struct {
		now   string
		quiet bool
		next  string
	}{
		{"2026-12-08 08:59", true, "2026-12-08 09:00"},
		{"2026-12-08 09:00", false, "2026-12-09 09:00"},
		{"2026-12-08 20:59", false, "2026-12-09 09:00"},
		{"2026-12-08 21:00", true, "2026-12-09 09:00"},
		{"2026-12-08 23:30", true, "2026-12-09 09:00"},
		{"2026-12-31 22:00", true, "2027-01-01 09:00"},
	}
	for _, c := range cases {
		now := at(c.now)
		if got := quiet(now); got != c.quiet {
			t.Errorf("%s: quiet = %v", c.now, got)
		}
		if got := nextMorning(now); !got.Equal(at(c.next)) {
			t.Errorf("%s: next morning %v, want %s", c.now, got.In(ist), c.next)
		}
	}
	// The IST day starts at midnight IST, which is 6:30 PM UTC the day before.
	utc := time.Date(2026, 12, 8, 19, 0, 0, 0, time.UTC) // 12:30 AM IST on 9 Dec
	if got := dayStart(utc); !got.Equal(at("2026-12-09 00:00")) {
		t.Errorf("day start %v", got.In(ist))
	}
	if !quiet(utc) {
		t.Error("12:30 AM IST should be quiet")
	}
}

func TestVerdict(t *testing.T) {
	all := &Service{Everyone: true}
	ok := dbq.SendFactsRow{Channel: "offers", Email: "Team@Example.com", OffersOk: true}
	with := func(f func(*dbq.SendFactsRow)) dbq.SendFactsRow { r := ok; f(&r); return r }
	cases := []struct {
		name string
		s    *Service
		row  dbq.SendFactsRow
		want string
	}{
		{"shopper in production", all, with(func(r *dbq.SendFactsRow) { r.Email = "asha@example.com" }), verdictSend},
		{"called off", all, with(func(r *dbq.SendFactsRow) { r.CalledOff = true }), "called_off"},
		{"anonymised", all, with(func(r *dbq.SendFactsRow) { r.Anonymised = true }), "cannot_email"},
		{"no address", all, with(func(r *dbq.SendFactsRow) { r.Email = " " }), "cannot_email"},
		{"QA address", all, with(func(r *dbq.SendFactsRow) { r.Email = "qa-owner@qa.INVALID" }), "cannot_email"},
		{"offers no", all, with(func(r *dbq.SendFactsRow) { r.OffersOk = false }), "said_no"},
		{"batches no", all, with(func(r *dbq.SendFactsRow) { r.Channel = "new_batches" }), "said_no"},
		{"batches yes", all, with(func(r *dbq.SendFactsRow) { r.Channel, r.BatchesOk = "new_batches", true }), verdictSend},
		{"left the list", all, with(func(r *dbq.SendFactsRow) { r.Channel = "list" }), "said_no"},
		{"said no to review requests", all, with(func(r *dbq.SendFactsRow) { r.Channel = "reviews" }), "said_no"},
		{"review requests yes", all, with(func(r *dbq.SendFactsRow) { r.Channel, r.ReviewsOk = "reviews", true }), verdictSend},
		{"birthday today", all, with(func(r *dbq.SendFactsRow) { r.Channel, r.BirthdayGiven, r.BirthdayToday = "birthday", true, true }), verdictSend},
		{"birthday taken off", all, with(func(r *dbq.SendFactsRow) { r.Channel = "birthday" }), "said_no"},
		{"birthday was yesterday", all, with(func(r *dbq.SendFactsRow) { r.Channel, r.BirthdayGiven = "birthday", true }), "too_late"},
		{"on the list", all, with(func(r *dbq.SendFactsRow) { r.Channel, r.ListOk = "list", true }), verdictSend},
		{"had one today", all, with(func(r *dbq.SendFactsRow) { r.SentToday = true }), verdictTomorrow},
		// A no wins over "had one today": it is skipped for good, not held for tomorrow.
		{"no and had one", all, with(func(r *dbq.SendFactsRow) { r.SentToday, r.OffersOk = true, false }), "said_no"},
	}
	for _, c := range cases {
		if got := c.s.verdict(c.row); got != c.want {
			t.Errorf("%s: verdict %q, want %q", c.name, got, c.want)
		}
	}
}

func TestAfterSend(t *testing.T) {
	now := at("2026-12-08 12:00")
	cases := []struct {
		err                  error
		status, reason, stop string
		later                time.Time
	}{
		{nil, "sent", "", "", time.Time{}},
		{account.ErrMailOff, "queued", "", "not_set_up", now.Add(time.Hour)},
		{account.ErrMailQuota, "queued", "", "day_used_up", at("2026-12-09 09:00")},
		{account.ErrMailBusy, "queued", "", "slow_down", now.Add(time.Minute)},
		{fmt.Errorf("%w: answered 502", account.ErrMailDown), "queued", "", "sender_down", now.Add(30 * time.Minute)},
		{fmt.Errorf("%w: answered 422", account.ErrMailRefused), "failed", "refused", "", time.Time{}},
		// No clear answer: it may have arrived, so it is never sent again.
		{fmt.Errorf("%w: resend: %w", account.ErrMailFailed, context.DeadlineExceeded), "unknown", "no_answer", "no_answer", now.Add(30 * time.Minute)},
		{errors.New("smtp: connection reset"), "unknown", "no_answer", "no_answer", now.Add(30 * time.Minute)},
	}
	for _, c := range cases {
		status, reason, later, stop := afterSend(c.err, now)
		if status != c.status || reason != c.reason || stop != c.stop || !later.Equal(c.later) {
			t.Errorf("%v: %s/%s until %v stop %q", c.err, status, reason, later, stop)
		}
	}
}

func TestWhy(t *testing.T) {
	for ch, want := range map[string]string{"offers": "news and offers", "new_batches": "new batch opens", "list": "this piece", "reviews": "was delivered", "birthday": "your birthday"} {
		if got := why(ch, "NORAVÉ"); !strings.Contains(got, want) || !strings.Contains(got, "NORAVÉ") {
			t.Errorf("%s: %q", ch, got)
		}
	}
}

func TestToken(t *testing.T) {
	tok, hash, err := newToken()
	if err != nil {
		t.Fatal(err)
	}
	if !tokenPattern.MatchString(tok) || len(hash) != 32 || string(hash) != string(HashToken(tok)) {
		t.Fatalf("token %q hash %x", tok, hash)
	}
	if other, _, _ := newToken(); other == tok {
		t.Fatal("two tokens were the same")
	}
}

// A malformed link is answered before any database work, and a run needs Mission Control's signature.
func TestHandlerRefusals(t *testing.T) {
	h := &Handler{Service: &Service{}, Keys: internalcall.Keys{"k1": make([]byte, 32)}}
	r := chi.NewRouter()
	Routes(r, h)
	InternalRoutes(r, h)
	for _, c := range []struct {
		method, path string
		want         int
	}{
		{http.MethodGet, "/unsubscribe/short", http.StatusNotFound},
		{http.MethodPost, "/unsubscribe/" + strings.Repeat("a", 42) + "!", http.StatusNotFound},
		{http.MethodPost, "/messages/run", http.StatusUnauthorized},
		{http.MethodPost, "/messages/email", http.StatusUnauthorized},
		{http.MethodPost, "/messages/preview", http.StatusUnauthorized},
	} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(c.method, c.path, strings.NewReader("{}")))
		if w.Code != c.want {
			t.Errorf("%s %s: %d, want %d", c.method, c.path, w.Code, c.want)
		}
	}
}

// Opening the page never uses up a link's tries (mail scanners open links several times); the unsubscribe itself is
// limited per link.
func TestOnlyTheUnsubscribeIsLimitedPerLink(t *testing.T) {
	r := chi.NewRouter()
	Routes(r, &Handler{Service: &Service{}})
	path := "/unsubscribe/" + strings.Repeat("b", 42) + "!"
	for i := range 15 {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusNotFound {
			t.Fatalf("open %d: %d, want 404", i+1, w.Code)
		}
	}
	codes := make([]int, 0, unsubPerMin+1)
	for range unsubPerMin + 1 {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, path, nil))
		codes = append(codes, w.Code)
	}
	if codes[unsubPerMin-1] != http.StatusNotFound || codes[unsubPerMin] != http.StatusTooManyRequests {
		t.Fatalf("taps: %v, want %d answered then 429", codes, unsubPerMin)
	}
}

// signed is a call Mission Control signed with the test key.
func signed(t *testing.T, keys internalcall.Keys, path, body string) *http.Request {
	t.Helper()
	ts := fmt.Sprint(time.Now().Unix())
	nonce := strings.Repeat("n", 32)
	r := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set(internalcall.HeaderKeyID, "k1")
	r.Header.Set(internalcall.HeaderTimestamp, ts)
	r.Header.Set(internalcall.HeaderNonce, nonce)
	r.Header.Set(internalcall.HeaderEventID, "018f0000-0000-7000-8000-000000000001")
	r.Header.Set(internalcall.HeaderSignature, internalcall.Sign(keys["k1"], internalcall.Canonical(http.MethodPost, path, "k1", ts, nonce, []byte(body))))
	return r
}

// A campaign email Mission Control signed is still refused, before any database work, when it is not usable: an
// unknown channel, a bad code, no subject or time, or a field it does not know.
func TestSignedEmailIsChecked(t *testing.T) {
	keys := internalcall.Keys{"k1": make([]byte, 32)}
	r := chi.NewRouter()
	InternalRoutes(r, &Handler{Service: &Service{}, Keys: keys})
	const id, campaign = "018f0000-0000-7000-8000-0000000000aa", "018f0000-0000-7000-8000-0000000000bb"
	good := `"id":"` + id + `","campaign_id":"` + campaign + `","subject":"The new belts","body":"Hello","send_after":"2026-12-08T10:00:00Z"`
	for _, c := range []struct {
		name, body string
		want       int
	}{
		{"unknown channel", `{` + good + `,"channel":"everyone","code":"winter"}`, http.StatusUnprocessableEntity},
		{"bad code", `{` + good + `,"channel":"offers","code":"Winter Sale"}`, http.StatusUnprocessableEntity},
		{"no subject", `{"id":"` + id + `","campaign_id":"` + campaign + `","channel":"offers","code":"winter","subject":" ","body":"x","send_after":"2026-12-08T10:00:00Z"}`, http.StatusUnprocessableEntity},
		{"no time", `{"id":"` + id + `","campaign_id":"` + campaign + `","channel":"offers","code":"winter","subject":"Hi","body":"x"}`, http.StatusUnprocessableEntity},
		{"bad id", `{"id":"nope","call_off":true}`, http.StatusUnprocessableEntity},
		{"unknown field", `{` + good + `,"channel":"offers","code":"winter","to":"x@y.z"}`, http.StatusBadRequest},
	} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, signed(t, keys, "/messages/email", c.body))
		if w.Code != c.want {
			t.Errorf("%s: %d %s, want %d", c.name, w.Code, w.Body.String(), c.want)
		}
	}
}

// Step 15g: a campaign's picture is shown only from the store's own media host, and only a 16:9 variant's key.
func TestCampaignPictureAddress(t *testing.T) {
	s := &Service{MediaBase: "https://media.norave.in/"}
	cases := map[string]string{
		"media/0193a-b/v2-1f3a9c0e/16x9/960.webp": "https://media.norave.in/media/0193a-b/v2-1f3a9c0e/16x9/960.webp",
		"":                             "",
		"media/a/v1/orig/960.webp":     "",
		"https://evil.example/x.webp":  "",
		"media/a/v1/16x9/960.webp?x=1": "",
		"media/../../v1/16x9/960.webp": "",
	}
	for key, want := range cases {
		if got := s.image(key); got != want {
			t.Errorf("image(%q) = %q, want %q", key, got, want)
		}
	}
	if got := (&Service{}).image("media/a/v1/16x9/960.webp"); got != "" {
		t.Errorf("no media host still showed %q", got)
	}
}
