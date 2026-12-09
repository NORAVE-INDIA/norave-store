package people

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

// fakeStore is an in memory Store, so the rules and the handler run without a database. Closed lists, which the
// database tests cannot make, are covered here.
type fakeStore struct {
	lists     map[string]List // kind/slug
	people    map[string]Person
	tokens    map[string]string // hash -> person id
	joins     map[string]bool
	events    []string
	links     map[string]string
	visits    map[string]bool
	txCount   int
	agreed    []string          // session hashes that agreed to emails about every batch
	consents  []string          // choice records: channel, place, words, list
	yesBefore map[string]bool   // people who had said yes to every new batch before a signup
	toldOK    []string          // joins kept with a signed in shopper's yes to that list
	signups   map[string]string // person id -> page
	offers    []string          // person id and words of each ticked offers box
}

func newFake() *fakeStore {
	return &fakeStore{
		lists: map[string]List{"product/open": {ID: "p1", Open: true}, "product/shut": {ID: "p2", Open: false}, "collection/c": {ID: "c1", Open: true},
			"signup/home": {Open: true}, "signup/about": {Open: true}},
		people: map[string]Person{}, tokens: map[string]string{}, joins: map[string]bool{}, links: map[string]string{},
		visits: map[string]bool{"11111111-1111-4111-8111-111111111111": true},
	}
}

func (f *fakeStore) InTx(_ context.Context, fn func(Tx) error) error {
	f.txCount++
	return fn(f) // a failed join in the fake leaves what it wrote, so tests check refusals happen before writes
}
func (f *fakeStore) FindList(_ context.Context, kind, slug string) (List, bool, error) {
	l, ok := f.lists[kind+"/"+slug]
	return l, ok, nil
}
func (f *fakeStore) PersonByContact(_ context.Context, c Contact) (Person, bool, error) {
	p, ok := f.people[c.Value]
	return p, ok, nil
}
func (f *fakeStore) PersonByToken(_ context.Context, h []byte) (Person, bool, error) {
	id, ok := f.tokens[string(h)]
	if !ok {
		return Person{}, false, nil
	}
	for _, p := range f.people {
		if p.ID == id {
			return p, true, nil
		}
	}
	return Person{}, false, nil
}
func (f *fakeStore) AgreeAsShopper(_ context.Context, h []byte, words string) error {
	f.agreed = append(f.agreed, string(h))
	f.consents = append(f.consents, "new_batches:"+words)
	return nil
}
func (f *fakeStore) AddConsent(_ context.Context, person, channel, place, words, kind, list string) error {
	f.consents = append(f.consents, channel+":"+place+":"+words+":"+kind+list)
	return nil
}
func (f *fakeStore) PersonByID(_ context.Context, id string) (Person, bool, error) {
	for _, p := range f.people {
		if p.ID == id {
			return p, true, nil
		}
	}
	return Person{}, false, nil
}
func (f *fakeStore) MarkSignup(_ context.Context, person, page string) (bool, bool, error) {
	if f.signups == nil {
		f.signups = map[string]string{}
	}
	if _, ok := f.signups[person]; ok {
		return false, true, nil
	}
	f.signups[person] = page
	return true, f.yesBefore[person], nil
}
func (f *fakeStore) AgreeOffers(_ context.Context, person, words string) error {
	f.offers = append(f.offers, person+":"+words)
	return nil
}
func (f *fakeStore) AddPerson(_ context.Context, c Contact, _ string) (Person, bool, error) {
	p := Person{ID: "u" + c.Value}
	if c.Kind == Phone {
		p.Phone = c.Value
	} else {
		p.Email = c.Value
	}
	f.people[c.Value] = p
	return p, true, nil
}
func (f *fakeStore) AddJoin(_ context.Context, person, kind, list, _ string, toldOK bool) (bool, error) {
	k := person + kind + list
	if toldOK {
		f.toldOK = append(f.toldOK, k)
	}
	if f.joins[k] {
		return false, nil
	}
	f.joins[k] = true
	return true, nil
}
func (f *fakeStore) AddToken(_ context.Context, person string, h []byte, _ time.Time) error {
	f.tokens[string(h)] = person
	return nil
}
func (f *fakeStore) DropToken(_ context.Context, h []byte) error {
	delete(f.tokens, string(h))
	return nil
}
func (f *fakeStore) LinkVisitor(_ context.Context, v, p string) error {
	f.links[v] = p
	return nil
}
func (f *fakeStore) VisitKnown(_ context.Context, id string) (bool, error) { return f.visits[id], nil }
func (f *fakeStore) AddJoinEvent(_ context.Context, _, kind, slug string, _ time.Time) error {
	f.events = append(f.events, kind+"/"+slug)
	return nil
}

func TestJoinRules(t *testing.T) {
	cases := []struct {
		name string
		req  Request
		want error
	}{
		{"closed product", Request{List: ListRef{KindProduct, "shut"}, Contact: "9000000001"}, ErrListClosed},
		{"missing list", Request{List: ListRef{KindProduct, "nope"}, Contact: "9000000001"}, ErrListNotFound},
		{"bad slug", Request{List: ListRef{KindProduct, "Not A Slug"}, Contact: "9000000001"}, ErrListNotFound},
		{"bad kind", Request{List: ListRef{"order", "open"}, Contact: "9000000001"}, ErrListNotFound},
		{"bad number", Request{List: ListRef{KindProduct, "open"}, Contact: "12345"}, ErrBadContact},
		{"one tap with nothing", Request{List: ListRef{KindProduct, "open"}}, ErrContactNeeded},
		{"one tap with an unknown token", Request{List: ListRef{KindProduct, "open"}, Token: strings.Repeat("A", 43)}, ErrContactNeeded},
		{"one tap with a short token", Request{List: ListRef{KindProduct, "open"}, Token: "short"}, ErrContactNeeded},
	}
	for _, c := range cases {
		f := newFake()
		_, err := (&Service{Store: f}).Join(context.Background(), c.req)
		if !errors.Is(err, c.want) {
			t.Errorf("%s: err = %v, want %v", c.name, err, c.want)
		}
		if len(f.people) != 0 || len(f.joins) != 0 {
			t.Errorf("%s: a refused join saved something", c.name)
		}
	}
}

func TestJoinFlow(t *testing.T) {
	f := newFake()
	svc := &Service{Store: f, Now: func() time.Time { return time.Date(2026, 11, 15, 20, 0, 0, 0, time.UTC) }}
	ctx := context.Background()
	visit := "11111111-1111-4111-8111-111111111111"
	first, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Contact: "98765 43210", Visit: visit, Visitor: "abcdefghijklmnopqrstu", Consent: "all", Words: " We use this only to tell you. "})
	if err != nil || !first.Joined || first.Already || first.Token == "" || first.Contact != "+91 98••• ••210" {
		t.Fatalf("first = %+v, %v", first, err)
	}
	if len(f.events) != 1 || f.links["abcdefghijklmnopqrstu"] == "" {
		t.Errorf("events %v, links %v", f.events, f.links)
	}
	again, _ := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Contact: "9876543210", Token: first.Token, Visit: visit})
	if !again.Already || len(f.events) != 1 {
		t.Errorf("double join = %+v, events %v", again, f.events)
	}
	// Phase 6a: the new join keeps a yes for that one list with the words shown; joining again keeps no second one.
	if len(f.consents) != 1 || !strings.HasPrefix(f.consents[0], "list:notify:We use this only to tell you.:product") {
		t.Errorf("choice records = %q", f.consents)
	}
	// Typing your own number again on the browser that holds your token keeps that token: no new one.
	if again.Token != "" || len(f.tokens) != 1 {
		t.Errorf("same person typed again: token %q, tokens %d", again.Token, len(f.tokens))
	}
	tap, err := svc.Join(ctx, Request{List: ListRef{KindCollection, "c"}, Token: first.Token})
	if err != nil || !tap.Joined || tap.Token != "" {
		t.Fatalf("one tap = %+v, %v", tap, err)
	}
	// No visitor number is tied without Allow.
	f2 := newFake()
	if _, err := (&Service{Store: f2}).Join(ctx, Request{List: ListRef{KindProduct, "open"}, Contact: "9876543210", Visitor: "abcdefghijklmnopqrstu", Consent: "day"}); err != nil || len(f2.links) != 0 {
		t.Errorf("visitor linked without Allow: %v %v", f2.links, err)
	}
}

func TestHoneypot(t *testing.T) {
	f := newFake()
	res, err := (&Service{Store: f}).Join(context.Background(), Request{List: ListRef{KindProduct, "open"}, Contact: "9876543210", Honeypot: "x"})
	if err != nil || res.Saved || f.txCount != 0 {
		t.Errorf("honeypot = %+v, %v, transactions %d", res, err, f.txCount)
	}
}

func TestTokenExpiry(t *testing.T) {
	// 11:00 PM IST on 15 Nov is 5:30 PM UTC; midnight IST that night is 6:30 PM UTC.
	now := time.Date(2026, 11, 15, 17, 30, 0, 0, time.UTC)
	if got, want := TokenExpiry(now, "day"), time.Date(2026, 11, 15, 18, 30, 0, 0, time.UTC); !got.Equal(want) {
		t.Errorf("day expiry = %v, want %v", got, want)
	}
	if got := TokenExpiry(now, ""); !got.Equal(time.Date(2026, 11, 15, 18, 30, 0, 0, time.UTC)) {
		t.Errorf("no answer expiry = %v", got)
	}
	if got := TokenExpiry(now, "all"); got.Sub(now) != 365*24*time.Hour {
		t.Errorf("all expiry = %v", got)
	}
}

func TestHandlerAnswers(t *testing.T) {
	f := newFake()
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) { Routes(r, &Handler{Service: &Service{Store: f}}) })
	post := func(body string) (int, map[string]any) {
		req := httptest.NewRequest(http.MethodPost, "/v1/notify", strings.NewReader(body))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		var out map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return w.Code, out
	}
	cases := []struct {
		body string
		code int
		err  string
	}{
		{`{"list":{"kind":"product","slug":"open"},"contact":"9876543210"}`, 200, ""},
		{`{"list":{"kind":"product","slug":"open"},"contact":"9876543210","nv_hp_x":"x"}`, 202, ""},
		{`{"list":{"kind":"product","slug":"open"},"contact":"12"}`, 400, "VALIDATION"},
		{`{"list":{"kind":"product","slug":"open"}}`, 401, "CONTACT_NEEDED"},
		{`{"list":{"kind":"product","slug":"nope"},"contact":"9876543210"}`, 404, "LIST_NOT_FOUND"},
		{`{"list":{"kind":"product","slug":"shut"},"contact":"9876543210"}`, 409, "LIST_CLOSED"},
		{`{"list":{"kind":"product","slug":"open"},"contact":"9876543210","list_join":true}`, 400, "BAD_JSON"},
		{`{"list":{"kind":"product","slug":"open"},"contact":"9876543210","consent":"maybe"}`, 422, "VALIDATION"},
		{`not json`, 400, "BAD_JSON"},
	}
	for _, c := range cases {
		code, out := post(c.body)
		if code != c.code {
			t.Errorf("%s: status %d, want %d", c.body, code, c.code)
		}
		if c.err != "" {
			e, _ := out["error"].(map[string]any)
			if e["code"] != c.err {
				t.Errorf("%s: code %v, want %s", c.body, e["code"], c.err)
			}
		}
	}
	code, out := post(`{"list":{"kind":"product","slug":"open"},"contact":"9876543211"}`)
	if code != 200 || out["contact"] != "+91 98••• ••211" || out["joined"] != true {
		t.Errorf("answer = %d %v", code, out)
	}
	code, out = post(`{"list":{"kind":"product","slug":"open"},"contact":"12"}`)
	if f := out["error"].(map[string]any)["fields"].(map[string]any); code != 400 || f["contact"] != ContactMessage {
		t.Errorf("fields = %v", f)
	}
}

func TestAnswerNeverSaysAlreadyAndMasksWhatWasTyped(t *testing.T) {
	f := newFake()
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) { Routes(r, &Handler{Service: &Service{Store: f}}) })
	post := func(body string) map[string]any {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/v1/notify", strings.NewReader(body)))
		var out map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return out
	}
	// A phone only person, found again by typing their email as well: the answer shows the typed email, not the phone.
	f.people["+919876543210"] = Person{ID: "u1", Phone: "+919876543210", Email: "ana@example.com"}
	f.people["ana@example.com"] = f.people["+919876543210"]
	first := post(`{"list":{"kind":"product","slug":"open"},"contact":"ana@example.com"}`)
	second := post(`{"list":{"kind":"product","slug":"open"},"contact":"ana@example.com"}`)
	for _, out := range []map[string]any{first, second} {
		if _, has := out["already"]; has {
			t.Errorf("the answer says whether the person was already on the list: %v", out)
		}
		if out["contact"] != "a•••@example.com" {
			t.Errorf("contact = %v, want the masked form of what was typed", out["contact"])
		}
	}
	// Typing someone already known gives a token too, so the answer looks the same, but it works for nobody.
	if tok, _ := first["token"].(string); tok == "" || f.tokens[string(HashToken(tok))] != "" {
		t.Errorf("an existing person's contact: token %v, stored %q", first["token"], f.tokens[string(HashToken(tok))])
	}
	made := post(`{"list":{"kind":"product","slug":"open"},"contact":"bo@example.com"}`)
	tap := post(`{"list":{"kind":"product","slug":"shut"},"token":"` + made["token"].(string) + `"}`)
	if tap["error"] == nil {
		t.Fatalf("a closed list took a join: %v", tap)
	}
	tap = post(`{"list":{"kind":"collection","slug":"c"},"token":"` + made["token"].(string) + `"}`)
	if _, has := tap["contact"]; has || tap["joined"] != true {
		t.Errorf("one tap answer = %v, want joined with no contact at all", tap)
	}
}

func TestTypedContactOfAnExistingPersonTiesNoDevice(t *testing.T) {
	f := newFake()
	f.people["+919876543210"] = Person{ID: "u-old", Phone: "+919876543210"}
	svc := &Service{Store: f}
	ctx := context.Background()
	const visitor = "abcdefghijklmnopqrstu"
	res, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Contact: "9876543210", Visitor: visitor, Consent: "all"})
	if err != nil || !res.Joined || len(f.links) != 0 {
		t.Fatalf("existing person: %+v, %v, links %v", res, err, f.links)
	}
	// A person made by this very join does get the device link, and so does a token holder.
	res, err = svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Contact: "9876543211", Visitor: visitor, Consent: "all"})
	if err != nil || f.links[visitor] != "u+919876543211" {
		t.Fatalf("new person: %+v, %v, links %v", res, err, f.links)
	}
	delete(f.links, visitor)
	if _, err := svc.Join(ctx, Request{List: ListRef{KindCollection, "c"}, Token: res.Token, Visitor: visitor, Consent: "all"}); err != nil || f.links[visitor] != "u+919876543211" {
		t.Errorf("token holder not linked: %v, %v", f.links, err)
	}
}

func TestTypedNumberOfSomeoneElseEarnsNoToken(t *testing.T) {
	f := newFake()
	f.people["+919876543210"] = Person{ID: "u-old", Phone: "+919876543210"}
	f.tokens["their-own"] = "u-old"
	svc := &Service{Store: f}
	ctx := context.Background()
	const visitor = "abcdefghijklmnopqrstu"
	// A stranger types that number five times: a token that works for nobody (so the answer looks like a new
	// person's), no one tap, no device link, and the owner's token stays.
	for range MaxTokensPerPerson {
		res, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Contact: "9876543210", Visitor: visitor, Consent: "all"})
		if err != nil || !res.Joined || res.Token == "" {
			t.Fatalf("stranger join = %+v, %v", res, err)
		}
		if _, err := svc.Join(ctx, Request{List: ListRef{KindCollection, "c"}, Token: res.Token}); !errors.Is(err, ErrContactNeeded) {
			t.Fatalf("the stranger's token worked: %v", err)
		}
	}
	if len(f.tokens) != 1 || f.tokens["their-own"] != "u-old" || len(f.links) != 0 {
		t.Errorf("tokens %v, links %v", f.tokens, f.links)
	}
	// A browser holding another person's token that types this number loses that token (Not you) and gets none.
	f.tokens[string(HashToken("someone-else-token-000000000000000000000000"))] = "u-other"
	res, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Contact: "9876543210", Token: "someone-else-token-000000000000000000000000"})
	if err != nil || res.Token == "" || f.tokens[string(HashToken(res.Token))] != "" {
		t.Fatalf("not you join = %+v, %v", res, err)
	}
	if _, ok := f.tokens[string(HashToken("someone-else-token-000000000000000000000000"))]; ok {
		t.Error("the other person's token stayed")
	}
}

func TestSignedInJoinsInOneTapWithTheAccount(t *testing.T) {
	f := newFake()
	f.people["acct"] = Person{ID: "u-acct", Email: "ranch@example.com"}
	svc := &Service{Store: f, Who: func(_ context.Context, token string) (string, error) {
		if token == "good-session" {
			return "u-acct", nil
		}
		return "", nil
	}}
	ctx := context.Background()
	const visitor = "abcdefghijklmnopqrstu"
	res, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Session: "good-session", Visitor: visitor, Consent: "all", Visit: "11111111-1111-4111-8111-111111111111"})
	if err != nil || !res.Joined || res.Token != "" || res.Contact != "r•••@example.com" {
		t.Fatalf("signed in join = %+v, %v", res, err)
	}
	if !f.joins["u-acctproductp1"] || len(f.tokens) != 0 || len(f.links) != 0 {
		t.Errorf("joins %v, tokens %v, links %v", f.joins, f.tokens, f.links)
	}
	// Tapping Notify me is a yes to this list only: kept on the join, and no emails about every batch.
	if len(f.toldOK) != 1 || f.toldOK[0] != "u-acctproductp1" || len(f.agreed) != 0 {
		t.Errorf("told ok %v, agreed %v", f.toldOK, f.agreed)
	}
	// Ticking "Also email me when any new batch opens" agrees to every batch too.
	if _, err := svc.Join(ctx, Request{List: ListRef{KindCollection, "c"}, Session: "good-session", BatchEmails: true}); err != nil ||
		len(f.agreed) != 1 || f.agreed[0] != string(HashToken("good-session")) {
		t.Errorf("ticked: %v, agreed %v", err, f.agreed)
	}
	// Someone who already agreed is left as is.
	f.people["acct"] = Person{ID: "u-acct", Email: "ranch@example.com", ContactOK: true}
	if _, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Session: "good-session", BatchEmails: true}); err != nil || len(f.agreed) != 1 {
		t.Errorf("already agreed: %v, agreed %v", err, f.agreed)
	}
	// A session that is not signed in asks for a contact, as before.
	if _, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Session: "stale"}); !errors.Is(err, ErrContactNeeded) {
		t.Errorf("stale session = %v", err)
	}
	// A typed contact while signed in still goes on its own person.
	typed, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Session: "good-session", Contact: "9876543210"})
	if err != nil || typed.Contact != "+91 98••• ••210" || !f.joins["u+919876543210productp1"] {
		t.Errorf("typed while signed in = %+v, %v, joins %v", typed, err, f.joins)
	}
	// A session lookup that fails is an error, not a guest join.
	svc.Who = func(context.Context, string) (string, error) { return "", errors.New("database down") }
	if _, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Session: "good-session"}); err == nil {
		t.Error("a failed session lookup joined")
	}
}

func TestSignupForEveryBatch(t *testing.T) {
	f := newFake()
	svc := &Service{Store: f, Who: func(_ context.Context, token string) (string, error) {
		if token == "good-session" {
			return "u-acct", nil
		}
		return "", nil
	}}
	ctx := context.Background()
	const visit = "11111111-1111-4111-8111-111111111111"
	// A new number: a person on no list, who keeps the page, gets a token, and writes no join or event.
	res, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "home"}, Contact: "9876543210", Visit: visit})
	if err != nil || !res.Joined || res.Token == "" || f.signups["u+919876543210"] != "home" {
		t.Fatalf("signup = %+v, %v, signups %v", res, err, f.signups)
	}
	if len(f.joins) != 0 || len(f.events) != 1 || f.events[0] != "signup/home" {
		t.Errorf("a signup wrote joins %v, events %v", f.joins, f.events)
	}
	// Phase 6a: a page that sent no words is still recorded, saying so.
	if len(f.consents) != 1 || f.consents[0] != "new_batches:signup:"+noWords+":" {
		t.Errorf("choice records = %q", f.consents)
	}
	// The same number again answers the same and changes nothing: a signup never says who is known.
	f.signups = nil
	again, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "about"}, Contact: "9876543210"})
	if err != nil || !again.Joined || again.Contact != res.Contact || len(f.signups) != 0 {
		t.Errorf("again = %+v, %v, signups %v", again, err, f.signups)
	}
	// This browser's own token signs up the person it made, even though they are known.
	f.signups = nil
	if _, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "about"}, Token: res.Token}); err != nil || f.signups["u+919876543210"] != "about" {
		t.Errorf("token signup: %v, signups %v", err, f.signups)
	}
	// Signed in: one tap agrees to every batch for the account and keeps the page.
	f.people["acct"] = Person{ID: "u-acct", Email: "ranch@example.com"}
	f.consents = nil
	if _, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "home"}, Session: "good-session", Words: "Every batch"}); err != nil || f.signups["u-acct"] != "home" {
		t.Errorf("signed in signup: %v, signups %v", err, f.signups)
	}
	// Recorded once, on the signup form, whether signed in or not (the account had not said yes before).
	if len(f.consents) != 1 || f.consents[0] != "new_batches:signup:Every batch:" || len(f.agreed) != 0 {
		t.Errorf("signed in signup choice records = %q, agreed %v", f.consents, f.agreed)
	}
	// Signing up again, or with a yes given before in the account, is no new choice: no second record.
	f.consents, f.signups = nil, nil
	f.yesBefore = map[string]bool{"u-acct": true}
	if _, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "about"}, Session: "good-session", Words: "Every batch"}); err != nil || len(f.consents) != 0 {
		t.Errorf("a signup after a yes: %v, records %q", err, f.consents)
	}
	// A page word that is not an address word, or a page that does not exist, is refused before anything is saved.
	for _, page := range []string{"../home", "free-gift"} {
		if _, err := svc.Join(ctx, Request{List: ListRef{KindSignup, page}, Contact: "9000000009"}); !errors.Is(err, ErrListNotFound) {
			t.Errorf("page %q = %v", page, err)
		}
	}
}

// Step 15g: a ticked offers box on a signup says yes to offers for the same people a signup counts, never for typed
// details someone already gave, and never from a product's Notify me.
func TestSignupOffersBox(t *testing.T) {
	f := newFake()
	svc := &Service{Store: f}
	ctx := context.Background()
	res, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "home"}, Contact: "new@example.com", Offers: true, OffersWords: "Also send me offers"})
	if err != nil || len(f.offers) != 1 || f.offers[0] != "unew@example.com:Also send me offers" {
		t.Fatalf("new person: %v, offers %q", err, f.offers)
	}
	// Left unticked: no yes.
	f.offers = nil
	if _, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "home"}, Contact: "other@example.com"}); err != nil || len(f.offers) != 0 {
		t.Errorf("unticked: %v, offers %q", err, f.offers)
	}
	// Someone typing a known email cannot say yes for its owner.
	if _, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "about"}, Contact: "new@example.com", Offers: true}); err != nil || len(f.offers) != 0 {
		t.Errorf("known typed contact: %v, offers %q", err, f.offers)
	}
	// This browser's own token may; a page that sent no words is recorded saying so.
	if _, err := svc.Join(ctx, Request{List: ListRef{KindSignup, "about"}, Token: res.Token, Offers: true}); err != nil || len(f.offers) != 1 || f.offers[0] != "unew@example.com:"+noWords {
		t.Errorf("token: %v, offers %q", err, f.offers)
	}
	// A product's Notify me ignores the box.
	f.offers = nil
	if _, err := svc.Join(ctx, Request{List: ListRef{KindProduct, "open"}, Contact: "third@example.com", Offers: true}); err != nil || len(f.offers) != 0 {
		t.Errorf("product join: %v, offers %q", err, f.offers)
	}
}
