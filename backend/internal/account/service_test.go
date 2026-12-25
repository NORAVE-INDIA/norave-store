package account

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account/fakegoogle"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// memStore is a small stand-in for the database functions, enough to test the service's own rules. The real
// functions are tested against the database in db_test.go.
type memStore struct {
	mu       sync.Mutex
	flows    map[string]Flow
	sessions map[string]Session // by token hash
	people   map[string]Shopper
	subjects map[string]string // Google subject to person
	blocked  map[string]bool
	signIns  []SignIn
	events   []string
	n        int
	// Email codes and passwords (email_test.go).
	codes     map[string]memCode           // by secret hash
	sent      map[string]int               // codes sent per email
	passwords map[string]string            // by email, lower case
	wrong     map[string]int               // password tries per email
	proved    map[string]bool              // by token hash: the inbox was just proved on this session
	joins     map[string][]ListJoin        // Notify me lists by person
	sizes     map[string]map[string]string // Your sizes by person, then kind (sizes_test.go)
	choices   map[string][]string
	saved     map[string][]dbq.SavedPieceIDsRow // Saved pieces by person, newest first (saved_test.go)
	live      map[string]pgtype.UUID            // live products by web address
	kept      map[string][]dbq.CodesKeptForRow  // codes kept for one shopper, by person (codes_test.go)
	profiles  map[string]memProfile             // onboarding profiles by person (profile_test.go)
	homeApp   map[string][]string               // devices the store is an app on, by person (profile_test.go)
}

func newMem() *memStore {
	return &memStore{flows: map[string]Flow{}, sessions: map[string]Session{}, people: map[string]Shopper{},
		subjects: map[string]string{}, blocked: map[string]bool{}, codes: map[string]memCode{}, sent: map[string]int{},
		passwords: map[string]string{}, wrong: map[string]int{}, proved: map[string]bool{}, joins: map[string][]ListJoin{}}
}

func (m *memStore) PutAuthFlow(_ context.Context, h []byte, f Flow) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.flows[string(h)] = f
	return nil
}

func (m *memStore) TakeAuthFlow(_ context.Context, h []byte) (Flow, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	f, ok := m.flows[string(h)]
	if !ok {
		return Flow{}, errNoSuchFlow
	}
	delete(m.flows, string(h))
	return f, nil
}

func (m *memStore) SignInGoogle(_ context.Context, in SignIn) (SignedIn, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.signIns = append(m.signIns, in)
	id, ok := m.subjects[in.Subject]
	isNew := !ok
	if !ok {
		m.n++
		id = "00000000-0000-7000-8000-00000000000" + string(rune('0'+m.n))
		m.subjects[in.Subject] = id
		m.people[id] = Shopper{Name: in.Name, Email: in.Email}
	}
	if m.blocked[id] {
		return SignedIn{}, ErrBlocked
	}
	if in.OldHash != nil {
		delete(m.sessions, string(in.OldHash))
	}
	m.sessions[string(in.TokenHash)] = Session{CustomerID: id, SessionID: id}
	m.proved[string(in.TokenHash)] = true
	return SignedIn{CustomerID: id, IsNew: isNew}, nil
}

func (m *memStore) SessionShopper(_ context.Context, h []byte) (Session, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[string(h)]
	if !ok {
		return Session{}, errNoSession
	}
	return s, nil
}

func (m *memStore) Shopper(_ context.Context, id string) (Shopper, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.people[id]
	if !ok {
		return Shopper{}, errNoSuchPerson
	}
	return p, nil
}

func (m *memStore) Devices(context.Context, []byte) ([]Device, error) { return []Device{}, nil }

func (m *memStore) Lists(_ context.Context, customer string) ([]ListJoin, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]ListJoin{}, m.joins[customer]...), nil
}

func (m *memStore) Leave(_ context.Context, customer, id string) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i, j := range m.joins[customer] {
		if j.ID == id {
			m.joins[customer] = append(m.joins[customer][:i], m.joins[customer][i+1:]...)
			return true, nil
		}
	}
	return false, nil
}

func (m *memStore) SignOut(_ context.Context, h []byte, _ string, _ bool) (int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.sessions[string(h)]; !ok {
		return 0, nil
	}
	delete(m.sessions, string(h))
	return 1, nil
}

func (m *memStore) Update(_ context.Context, h []byte, name *string, c Choice) (bool, error) {
	batch := c.Batches
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[string(h)]
	if !ok {
		return false, nil
	}
	p := m.people[s.CustomerID]
	if name != nil {
		p.Name = *name
	}
	if batch != nil {
		p.BatchEmails = *batch
	}
	m.people[s.CustomerID] = p
	return true, nil
}

func (m *memStore) Delete(context.Context, []byte, string) (string, error) { return "wrong_email", nil }

func (m *memStore) VisitKnown(context.Context, string) (bool, error) { return true, nil }

func (m *memStore) AddEvent(_ context.Context, _, name, _ string, _ time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.events = append(m.events, name)
	return nil
}

type rig struct {
	svc    *Service
	mem    *memStore
	google *fakegoogle.Server
}

const (
	testClientID = "test-client.apps.example"
	testSecret   = "test-secret"
	testVisit    = "0190a000-0000-7000-8000-000000000001"
)

func newRig(t *testing.T) *rig {
	t.Helper()
	fg := &fakegoogle.Server{ClientID: testClientID, ClientSecret: testSecret,
		Auto: &fakegoogle.Person{Subject: "sub-1", Email: "Shopper@Example.com", Name: "  Test   Shopper "}}
	srv := httptest.NewServer(fg)
	t.Cleanup(srv.Close)
	fg.Issuer = srv.URL
	mem := newMem()
	svc := &Service{Store: mem, Google: &OIDC{Issuer: srv.URL, RedirectURL: "http://localhost:3100/auth/google/callback"},
		DevKeys: Keys{ClientID: testClientID, ClientSecret: testSecret}}
	return &rig{svc: svc, mem: mem, google: fg}
}

// visitGoogle plays the browser at Google: it opens the sign in address and reads where Google sends it back.
func visitGoogle(t *testing.T, authURL string) (code, state string) {
	t.Helper()
	c := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := c.Get(authURL)
	if err != nil {
		t.Fatalf("open Google: %v", err)
	}
	defer func() { _ = res.Body.Close() }()
	loc, err := url.Parse(res.Header.Get("Location"))
	if err != nil || res.StatusCode != http.StatusFound {
		t.Fatalf("Google did not send the browser back: %d %q", res.StatusCode, res.Header.Get("Location"))
	}
	if !strings.HasPrefix(loc.String(), "http://localhost:3100/auth/google/callback?") {
		t.Fatalf("sent back to the wrong place: %s", loc)
	}
	return loc.Query().Get("code"), loc.Query().Get("state")
}

func (r *rig) signIn(t *testing.T, next, old string) (Finished, error) {
	t.Helper()
	ctx := context.Background()
	st, err := r.svc.Start(ctx, next)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	code, state := visitGoogle(t, st.URL)
	return r.svc.Finish(ctx, FinishIn{FlowSecret: st.FlowSecret, Code: code, State: state, OldToken: old,
		UserAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
		Visit:     testVisit})
}

func TestSignInMakesAnAccountThenFindsIt(t *testing.T) {
	r := newRig(t)
	first, err := r.signIn(t, "/products/hat", "")
	if err != nil {
		t.Fatalf("first sign in: %v", err)
	}
	if !first.IsNew || first.Next != "/products/hat" || !tokenRe.MatchString(first.Token) {
		t.Fatalf("first sign in = %+v", first)
	}
	got := r.mem.signIns[0]
	if got.Name != "Test Shopper" || got.Email != "Shopper@Example.com" || got.Device != "iPhone, Safari" || got.Visit != testVisit {
		t.Fatalf("what reached the database = %+v", got)
	}
	me, err := r.svc.Me(context.Background(), first.Token)
	if err != nil || me.Name != "Test Shopper" {
		t.Fatalf("me = %+v, %v", me, err)
	}
	second, err := r.signIn(t, "", first.Token)
	if err != nil || second.IsNew || second.Next != "/" {
		t.Fatalf("second sign in = %+v, %v", second, err)
	}
	if _, err := r.svc.Me(context.Background(), first.Token); !errors.Is(err, ErrSignedOut) {
		t.Fatalf("the old session should have ended, got %v", err)
	}
	if strings.Join(r.mem.events, ",") != EventSignedUp+","+EventSignedIn {
		t.Fatalf("events = %v", r.mem.events)
	}
}

func TestGoogleAnswersThatAreRefused(t *testing.T) {
	cases := []struct {
		name   string
		tamper fakegoogle.Tamper
		person *fakegoogle.Person
		want   error
	}{
		{"another app's token", fakegoogle.Tamper{Audience: "someone-else"}, nil, ErrGoogle},
		{"another issuer", fakegoogle.Tamper{Issuer: "https://evil.example"}, nil, ErrGoogle},
		{"a wrong nonce", fakegoogle.Tamper{Nonce: "not-the-nonce-we-sent-not-the-nonce-we-sent"}, nil, ErrGoogle},
		{"an expired token", fakegoogle.Tamper{Expired: true}, nil, ErrGoogle},
		{"an email Google has not confirmed", fakegoogle.Tamper{}, &fakegoogle.Person{Subject: "s", Email: "a@example.com", Unverified: true}, ErrUnverified},
		{"no email", fakegoogle.Tamper{}, &fakegoogle.Person{Subject: "s"}, ErrUnverified},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(t)
			r.google.Tamper = tc.tamper
			if tc.person != nil {
				r.google.Auto = tc.person
			}
			if _, err := r.signIn(t, "/", ""); !errors.Is(err, tc.want) {
				t.Fatalf("got %v, want %v", err, tc.want)
			}
			if len(r.mem.sessions) != 0 {
				t.Fatal("a refused sign in must make no session")
			}
		})
	}
}

func TestTheFlowIsTakenOnceAndMustMatch(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	st, err := r.svc.Start(ctx, "/")
	if err != nil {
		t.Fatal(err)
	}
	code, state := visitGoogle(t, st.URL)
	if _, err := r.svc.Finish(ctx, FinishIn{FlowSecret: st.FlowSecret, Code: code, State: state + "x"}); !errors.Is(err, ErrFlowGone) {
		t.Fatalf("a wrong state = %v", err)
	}
	// The wrong state used the flow up, so the right one cannot be replayed afterwards.
	if _, err := r.svc.Finish(ctx, FinishIn{FlowSecret: st.FlowSecret, Code: code, State: state}); !errors.Is(err, ErrFlowGone) {
		t.Fatalf("a reused flow = %v", err)
	}
	other, err := r.svc.Start(ctx, "/")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.svc.Finish(ctx, FinishIn{FlowSecret: "not-a-secret", Code: "c", State: other.FlowSecret}); !errors.Is(err, ErrFlowGone) {
		t.Fatalf("a made up flow = %v", err)
	}
}

func TestBlockedPersonGetsNoSession(t *testing.T) {
	r := newRig(t)
	first, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	r.mem.blocked[r.mem.sessions[string(HashToken(first.Token))].CustomerID] = true
	if _, err := r.signIn(t, "/", ""); !errors.Is(err, ErrBlocked) {
		t.Fatalf("blocked = %v", err)
	}
}

func TestSignInIsOffWithoutKeys(t *testing.T) {
	r := newRig(t)
	r.svc.DevKeys = Keys{}
	if r.svc.Enabled(context.Background()) {
		t.Fatal("no keys should mean sign in is off")
	}
	if _, err := r.svc.Start(context.Background(), "/"); !errors.Is(err, ErrOff) {
		t.Fatalf("start without keys = %v", err)
	}
}

func TestUpdateCleansTheName(t *testing.T) {
	r := newRig(t)
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	name, on := " Simran\u202e  K ", true
	box := Choice{Batches: &on, Place: "account", Words: " Email me when a new batch opens. "}
	me, err := r.svc.Update(context.Background(), f.Token, &name, box)
	if err != nil || me.Name != "Simran K" || !me.BatchEmails {
		t.Fatalf("update = %+v, %v", me, err)
	}
	blank := "   "
	if _, err := r.svc.Update(context.Background(), f.Token, &blank, Choice{}); !errors.Is(err, ErrBadRequest) {
		t.Fatalf("a blank name = %v", err)
	}
	if _, err := r.svc.Update(context.Background(), "x", nil, box); !errors.Is(err, ErrSignedOut) {
		t.Fatalf("no session = %v", err)
	}
}

// Phase 6a: a choice is kept only with its place and the words shown, one box at a time.
func TestChoiceCheck(t *testing.T) {
	on := true
	long := strings.Repeat("a", 1001)
	for _, tc := range []struct {
		name string
		c    Choice
		ok   bool
	}{
		{"no choice", Choice{}, true},
		{"batches with words", Choice{Batches: &on, Place: "account", Words: "w"}, true},
		{"offers on the welcome", Choice{Offers: &on, Place: "welcome", Words: "w"}, true},
		{"an old page without place or words still saves", Choice{Batches: &on}, true},
		{"only a NUL for words", Choice{Offers: &on, Place: "welcome", Words: "\x00"}, true},
		{"words too long", Choice{Offers: &on, Place: "account", Words: long}, false},
		{"unknown place", Choice{Offers: &on, Place: "notify", Words: "w"}, false},
		{"two boxes at once", Choice{Batches: &on, Offers: &on, Place: "account", Words: "w"}, false},
		{"review requests", Choice{Reviews: &on, Place: "account", Words: "w"}, true},
		{"review requests with offers", Choice{Offers: &on, Reviews: &on, Place: "account", Words: "w"}, false},
	} {
		c := tc.c
		if got := c.check(); got != tc.ok {
			t.Errorf("%s: check = %v, want %v", tc.name, got, tc.ok)
		}
		if tc.ok && (c.Batches != nil || c.Offers != nil || c.Reviews != nil) && (c.Words == "" || c.Place == "" || strings.ContainsRune(c.Words, 0)) {
			t.Errorf("%s: kept place %q, words %q", tc.name, c.Place, c.Words)
		}
	}
}

func TestSafeNext(t *testing.T) {
	for in, want := range map[string]string{
		"/products/hat":                "/products/hat",
		"/collections/boots?size=9":    "/collections/boots?size=9",
		"":                             "/",
		"https://elsewhere.example":    "/",
		"//elsewhere.example":          "/",
		"/\\elsewhere.example":         "/",
		"/auth/google/callback":        "/",
		"/api/bag":                     "/",
		"/sign-in":                     "/",
		"/sign-in?next=/x":             "/",
		"/account":                     "/account",
		"/a\nb":                        "/",
		"/%2F/elsewhere.example":       "/",
		"/%5celsewhere.example":        "/",
		"/x%0d%0aSet-Cookie:a=b":       "/",
		"products":                     "/",
		"/" + strings.Repeat("a", 300): "/",
	} {
		if got := SafeNext(in); got != want {
			t.Errorf("SafeNext(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestCleanName(t *testing.T) {
	for in, want := range map[string]string{
		"  Simran   Dhindsa ":    "Simran Dhindsa",
		"a\tb\nc":                "a b c",
		"\u202eevil":             "evil",
		"Zoë 😊":                  "Zoë 😊",
		"\x00\x01":               "",
		strings.Repeat("é", 120): strings.Repeat("é", 80),
	} {
		if got := CleanName(in); got != want {
			t.Errorf("CleanName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDeviceName(t *testing.T) {
	for ua, want := range map[string]string{
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1": "iPhone, Safari",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1":  "iPhone, Chrome",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Instagram 350.0.0.0":      "iPhone, Instagram",
		"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36":                       "Android phone, Chrome",
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0":             "Mac, Edge",
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0":                                                        "Windows computer, Firefox",
		"": "Computer",
	} {
		if got := DeviceName(ua); got != want {
			t.Errorf("DeviceName(%q) = %q, want %q", ua, got, want)
		}
	}
}

func TestListsAndLeaveAreTheShoppersOwn(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	me, err := r.svc.Who(ctx, f.Token)
	if err != nil {
		t.Fatal(err)
	}
	const mine, theirs = "aaaaaaaa-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000002"
	r.mem.joins[me] = []ListJoin{{ID: mine, Kind: "product", Slug: "ranch-hat", Name: "Ranch hat"}}
	r.mem.joins["someone-else"] = []ListJoin{{ID: theirs, Kind: "product", Slug: "belt", Name: "Belt"}}
	got, err := r.svc.Lists(ctx, f.Token)
	if err != nil || len(got) != 1 || got[0].Slug != "ranch-hat" {
		t.Fatalf("lists = %+v, %v", got, err)
	}
	if err := r.svc.Leave(ctx, f.Token, theirs); !errors.Is(err, ErrNotOnList) {
		t.Errorf("left someone else's list: %v", err)
	}
	if err := r.svc.Leave(ctx, f.Token, "not-a-uuid"); !errors.Is(err, ErrBadRequest) {
		t.Errorf("bad id = %v", err)
	}
	if err := r.svc.Leave(ctx, "x", mine); !errors.Is(err, ErrSignedOut) {
		t.Errorf("no session = %v", err)
	}
	if err := r.svc.Leave(ctx, f.Token, mine); err != nil || len(r.mem.joins[me]) != 0 || len(r.mem.joins["someone-else"]) != 1 {
		t.Fatalf("leave = %v, joins %v", err, r.mem.joins)
	}
}
