package internalcall

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

// memStore behaves like PGStore: a nonce is used once, an event id is stored once.
type memStore struct {
	mu     sync.Mutex
	nonces map[string]bool
	events map[string]Event
	fail   error
}

func newMemStore() *memStore {
	return &memStore{nonces: map[string]bool{}, events: map[string]Event{}}
}

func (m *memStore) Record(_ context.Context, v Verified, ev Event) (Outcome, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.fail != nil {
		return Accepted, m.fail
	}
	if m.nonces[v.Nonce] {
		return Replay, nil
	}
	m.nonces[v.Nonce] = true
	if _, dup := m.events[ev.EventID]; dup {
		return Duplicate, nil
	}
	m.events[ev.EventID] = ev
	return Accepted, nil
}

type rig struct {
	srv   http.Handler
	store *memStore
	keys  Keys
	now   time.Time
}

func newRig(t *testing.T) *rig {
	t.Helper()
	r := &rig{store: newMemStore(), keys: vectorKeys(t), now: time.Unix(vectorNow, 0)}
	h := &Handler{Keys: r.keys, Store: r.store, Now: func() time.Time { return r.now }}
	router := chi.NewRouter()
	router.Route("/internal/v1", func(cr chi.Router) { Routes(cr, h) })
	r.srv = router
	return r
}

type call struct {
	body        string
	ts          string
	nonce       string
	keyID       string
	eventID     string
	contentType string
	tamper      func(req *http.Request)
}

func (r *rig) send(c call) *httptest.ResponseRecorder {
	if c.body == "" {
		c.body = vectorBody
	}
	if c.ts == "" {
		c.ts = strconv.FormatInt(r.now.Unix(), 10)
	}
	if c.nonce == "" {
		c.nonce = vectorNonce
	}
	if c.keyID == "" {
		c.keyID = "k1"
	}
	if c.eventID == "" {
		c.eventID = vectorEventID
	}
	if c.contentType == "" {
		c.contentType = "application/json"
	}
	req := httptest.NewRequest(http.MethodPost, vectorPath, strings.NewReader(c.body))
	req.Header = signedHeaders(r.keys, c.keyID, c.ts, c.nonce, c.eventID, []byte(c.body))
	req.Header.Set("Content-Type", c.contentType)
	if c.tamper != nil {
		c.tamper(req)
	}
	rec := httptest.NewRecorder()
	r.srv.ServeHTTP(rec, req)
	return rec
}

func wantStatus(t *testing.T, rec *httptest.ResponseRecorder, status int, bodyHas string) {
	t.Helper()
	if rec.Code != status || !strings.Contains(rec.Body.String(), bodyHas) {
		t.Fatalf("got %d %s, want %d containing %q", rec.Code, rec.Body.String(), status, bodyHas)
	}
}

func TestSignedCallIsAccepted(t *testing.T) {
	r := newRig(t)
	wantStatus(t, r.send(call{}), 200, `"received":true,"duplicate":false,"purged":0`)
	if len(r.store.events) != 1 {
		t.Fatal("event not stored")
	}
}

func TestReplayedRequestIsRefused(t *testing.T) {
	r := newRig(t)
	wantStatus(t, r.send(call{}), 200, `"received":true`)
	wantStatus(t, r.send(call{}), 401, `"INVALID_SIGNATURE"`)
	// Still refused at the far edge of the clock window. The 15 minute life of the row is checked in the database test.
	r.now = r.now.Add(299 * time.Second)
	wantStatus(t, r.send(call{ts: vectorTimestamp}), 401, `"Not allowed."`)
}

func TestRequest301SecondsOldIsRefused(t *testing.T) {
	r := newRig(t)
	old := strconv.FormatInt(r.now.Unix()-301, 10)
	wantStatus(t, r.send(call{ts: old}), 401, `"INVALID_SIGNATURE"`)
	ok := strconv.FormatInt(r.now.Unix()-300, 10)
	wantStatus(t, r.send(call{ts: ok, nonce: "BBBBBBBBBBBBBBBBBBBBBB"}), 200, `"received":true`)
	if len(r.store.nonces) != 1 {
		t.Fatalf("a refused call stored a nonce: %v", r.store.nonces)
	}
}

func TestBodyChangedByOneByteIsRefused(t *testing.T) {
	r := newRig(t)
	rec := r.send(call{tamper: func(req *http.Request) {
		changed := strings.Replace(vectorBody, `"entity_version":1`, `"entity_version":2`, 1)
		req.Body = nopCloser{strings.NewReader(changed)}
		req.ContentLength = int64(len(changed))
	}})
	wantStatus(t, rec, 401, `"INVALID_SIGNATURE"`)
	if len(r.store.nonces) != 0 || len(r.store.events) != 0 {
		t.Fatal("a refused call wrote to the store")
	}
}

type nopCloser struct{ *strings.Reader }

func (nopCloser) Close() error { return nil }

func TestWrongOrUnknownKeyIsRefused(t *testing.T) {
	r := newRig(t)
	wantStatus(t, r.send(call{tamper: func(req *http.Request) { req.Header.Set(HeaderKeyID, "zz") }}), 401, `"Not allowed."`)
	wantStatus(t, r.send(call{tamper: func(req *http.Request) {
		req.Header.Set(HeaderSignature, Sign(make([]byte, 32), "anything"))
	}}), 401, `"Not allowed."`)
}

func TestEveryCauseGivesTheSameAnswer(t *testing.T) {
	r := newRig(t)
	causes := map[string]call{
		"missing signature": {tamper: func(req *http.Request) { req.Header.Del(HeaderSignature) }},
		"unknown key":       {tamper: func(req *http.Request) { req.Header.Set(HeaderKeyID, "zz") }},
		"bad timestamp":     {ts: "abc"},
		"stale":             {ts: strconv.FormatInt(r.now.Unix()-1000, 10)},
		"bad signature":     {tamper: func(req *http.Request) { req.Header.Set(HeaderSignature, "v1="+strings.Repeat("0", 64)) }},
	}
	var first string
	for name, c := range causes {
		rec := r.send(c)
		if rec.Code != 401 {
			t.Fatalf("%s: got %d", name, rec.Code)
		}
		// Compare everything except the request id.
		body := strings.Join(strings.Fields(rec.Body.String()), "")
		if i := strings.Index(body, `,"request_id"`); i >= 0 {
			body = body[:i]
		}
		if first == "" {
			first = body
		} else if body != first {
			t.Fatalf("%s: answer differs: %s vs %s", name, body, first)
		}
	}
}

func TestOversizeBodyAnswers413BeforeSignatureWork(t *testing.T) {
	r := newRig(t)
	big := strings.Repeat("a", MaxBodyBytes+1)
	// No headers at all: a signature check would say 401, so 413 proves the size check ran first.
	req := httptest.NewRequest(http.MethodPost, vectorPath, strings.NewReader(big))
	rec := httptest.NewRecorder()
	r.srv.ServeHTTP(rec, req)
	wantStatus(t, rec, 413, `"TOO_LARGE"`)

	// Same when the length is not announced.
	req = httptest.NewRequest(http.MethodPost, vectorPath, nopCloser{strings.NewReader(big)})
	req.ContentLength = -1
	rec = httptest.NewRecorder()
	r.srv.ServeHTTP(rec, req)
	wantStatus(t, rec, 413, `"TOO_LARGE"`)

	// Exactly at the limit is not too large (it fails later, as unsigned).
	req = httptest.NewRequest(http.MethodPost, vectorPath, strings.NewReader(strings.Repeat("a", MaxBodyBytes)))
	rec = httptest.NewRecorder()
	r.srv.ServeHTTP(rec, req)
	if rec.Code == 413 {
		t.Fatal("a body of exactly the limit was refused as too large")
	}
}

func TestMethodAndContentType(t *testing.T) {
	r := newRig(t)
	req := httptest.NewRequest(http.MethodGet, vectorPath, nil)
	rec := httptest.NewRecorder()
	r.srv.ServeHTTP(rec, req)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET got %d", rec.Code)
	}
	wantStatus(t, r.send(call{contentType: "text/plain"}), 415, `"UNSUPPORTED_MEDIA_TYPE"`)
	wantStatus(t, r.send(call{contentType: "application/json; charset=utf-8", nonce: "CCCCCCCCCCCCCCCCCCCCCC"}), 200, `"received":true`)
}

func TestDuplicateEventIDAnsweredOnce(t *testing.T) {
	r := newRig(t)
	wantStatus(t, r.send(call{nonce: "AAAAAAAAAAAAAAAAAAAAAA"}), 200, `"duplicate":false`)
	wantStatus(t, r.send(call{nonce: "BBBBBBBBBBBBBBBBBBBBBB"}), 200, `"received":true,"duplicate":true,"purged":0`)
	if len(r.store.events) != 1 {
		t.Fatalf("events stored: %d", len(r.store.events))
	}
}

type fakePurger struct{ calls [][]string }

func (f *fakePurger) PurgeTags(tags []string) int {
	f.calls = append(f.calls, tags)
	return len(tags)
}

// The cache is cleared with the event's own tags on a new event and again on a repeat (a retry may reach another
// instance), never on a replayed request.
func TestPurgeFollowsTheEvent(t *testing.T) {
	r := newRig(t)
	p := &fakePurger{}
	h := &Handler{Keys: r.keys, Store: r.store, Cache: p, Now: func() time.Time { return r.now }}
	router := chi.NewRouter()
	router.Route("/internal/v1", func(cr chi.Router) { Routes(cr, h) })
	r.srv = router

	ev, err := ParseEvent([]byte(vectorBody))
	if err != nil {
		t.Fatal(err)
	}
	n := len(ev.Tags)
	wantStatus(t, r.send(call{nonce: "AAAAAAAAAAAAAAAAAAAAAA"}), 200, `"duplicate":false,"purged":`+strconv.Itoa(n))
	wantStatus(t, r.send(call{nonce: "BBBBBBBBBBBBBBBBBBBBBB"}), 200, `"duplicate":true,"purged":`+strconv.Itoa(n))
	if rec := r.send(call{nonce: "BBBBBBBBBBBBBBBBBBBBBB"}); rec.Code != http.StatusUnauthorized {
		t.Fatalf("replay got %d", rec.Code)
	}
	if len(p.calls) != 2 {
		t.Fatalf("purges: %d, want 2 (new and repeat, not replay)", len(p.calls))
	}
	for _, c := range p.calls {
		if strings.Join(c, ",") != strings.Join(ev.Tags, ",") {
			t.Fatalf("purged %v, want the event tags %v", c, ev.Tags)
		}
	}
}

func TestSignedButInvalidBodyIs400(t *testing.T) {
	r := newRig(t)
	bad := strings.Replace(vectorBody, "product.published", "product.exploded", 1)
	wantStatus(t, r.send(call{body: bad}), 400, `"VALIDATION"`)
	unknown := strings.Replace(vectorBody, `"tags"`, `"extra":1,"tags"`, 1)
	wantStatus(t, r.send(call{body: unknown}), 400, `"VALIDATION"`)
	// The header and the signed body must name the same event.
	wantStatus(t, r.send(call{eventID: "018f0000-0000-7000-8000-0000000000ff"}), 400, `"VALIDATION"`)
	if len(r.store.nonces) != 0 {
		t.Fatal("an invalid body used up a nonce")
	}
}

func TestNotConfiguredAnswers503(t *testing.T) {
	router := chi.NewRouter()
	router.Route("/internal/v1", func(cr chi.Router) { Routes(cr, &Handler{}) })
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, vectorPath, strings.NewReader("{}")))
	wantStatus(t, rec, 503, `"INTERNAL_NOT_CONFIGURED"`)
}

func TestStoreFailureIs500AndLeaksNothing(t *testing.T) {
	r := newRig(t)
	r.store.fail = errors.New("connection refused to secret-host")
	rec := r.send(call{})
	wantStatus(t, rec, 500, `"INTERNAL"`)
	if strings.Contains(rec.Body.String(), "secret-host") {
		t.Fatal("internal error text leaked")
	}
}

func TestFiftyParallelCallsAndOneRepeatedNonce(t *testing.T) {
	r := newRig(t)
	var wg sync.WaitGroup
	codes := make([]int, 50)
	for i := 0; i < 50; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			id := "018f0000-0000-7000-8000-" + leftPad(strconv.Itoa(i+10), 12)
			body := strings.Replace(vectorBody, vectorEventID, id, 1)
			nonce := "N" + leftPad(strconv.Itoa(i), 21)
			codes[i] = r.send(call{body: body, eventID: id, nonce: nonce}).Code
		}()
	}
	wg.Wait()
	for i, c := range codes {
		if c != 200 {
			t.Fatalf("call %d got %d", i, c)
		}
	}
	// One nonce used by many at once is accepted exactly once.
	var ok int
	var mu sync.Mutex
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			id := "018f0000-0000-7000-8000-" + leftPad(strconv.Itoa(i+500), 12)
			body := strings.Replace(vectorBody, vectorEventID, id, 1)
			if r.send(call{body: body, eventID: id, nonce: "SAMEnonceSAMEnonceSAME"}).Code == 200 {
				mu.Lock()
				ok++
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if ok != 1 {
		t.Fatalf("the shared nonce was accepted %d times", ok)
	}
}

func leftPad(s string, n int) string {
	for len(s) < n {
		s = "0" + s
	}
	return s
}
