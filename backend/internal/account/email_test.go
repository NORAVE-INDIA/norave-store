package account

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account/fakemail"
)

// memCode is a code the stand-in database keeps.
type memCode struct {
	email    string
	codeHash []byte
	tries    int
	next     string
	network  string
}

func (m *memStore) PutEmailCode(_ context.Context, secretHash []byte, email string, codeHash []byte, next, network string) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := strings.ToLower(email) + "|" + network
	if m.sent[key] >= 3 {
		return false, nil
	}
	m.sent[key]++
	m.codes[string(secretHash)] = memCode{email: email, codeHash: codeHash, next: next, network: network}
	return true, nil
}

func (m *memStore) DropEmailCode(_ context.Context, secretHash []byte) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if c, ok := m.codes[string(secretHash)]; ok {
		m.sent[strings.ToLower(c.email)+"|"+c.network]--
		delete(m.codes, string(secretHash))
	}
	return nil
}

// personByEmail finds a person by email, or makes one. Must hold m.mu.
func (m *memStore) personByEmail(email string) (string, bool) {
	for id, p := range m.people {
		if strings.EqualFold(p.Email, email) {
			return id, false
		}
	}
	m.n++
	id := "00000000-0000-7000-8000-00000000001" + string(rune('0'+m.n))
	m.people[id] = Shopper{Email: email}
	return id, true
}

func (m *memStore) SignInEmailCode(_ context.Context, in CodeSignIn) (CodeSignedIn, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.codes[string(in.SecretHash)]
	if !ok {
		return CodeSignedIn{Result: "expired"}, nil
	}
	if !bytes.Equal(c.codeHash, in.CodeHash) {
		c.tries++
		if c.tries >= 5 {
			delete(m.codes, string(in.SecretHash))
			return CodeSignedIn{Result: "expired"}, nil
		}
		m.codes[string(in.SecretHash)] = c
		return CodeSignedIn{Result: "wrong"}, nil
	}
	delete(m.codes, string(in.SecretHash))
	id, isNew := m.personByEmail(c.email)
	if m.blocked[id] {
		return CodeSignedIn{Result: "blocked"}, nil
	}
	if in.OldHash != nil {
		delete(m.sessions, string(in.OldHash))
	}
	m.sessions[string(in.TokenHash)] = Session{CustomerID: id, SessionID: id}
	m.proved[string(in.TokenHash)] = true
	return CodeSignedIn{Result: "ok", CustomerID: id, IsNew: isNew, Next: c.next,
		HasPassword: m.passwords[strings.ToLower(c.email)] != ""}, nil
}

func (m *memStore) PasswordTry(_ context.Context, email, _ string) (PasswordLook, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := strings.ToLower(email)
	before := m.wrong[key]
	m.wrong[key]++
	return PasswordLook{Hash: m.passwords[key], RecentTries: before}, nil
}

func (m *memStore) SignInPassword(_ context.Context, in PasswordSignInRow) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.passwords[strings.ToLower(in.Email)] != in.Hash {
		return "changed", nil
	}
	id, _ := m.personByEmail(in.Email)
	if m.blocked[id] {
		return "blocked", nil
	}
	m.sessions[string(in.TokenHash)] = Session{CustomerID: id, SessionID: id}
	return "ok", nil
}

func (m *memStore) SetPassword(_ context.Context, tokenHash []byte, hash string) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[string(tokenHash)]
	if !ok {
		return "not_signed_in", nil
	}
	if !m.proved[string(tokenHash)] {
		return "not_fresh", nil
	}
	m.passwords[strings.ToLower(m.people[s.CustomerID].Email)] = hash
	return "set", nil
}

func (m *memStore) SignInState(_ context.Context, tokenHash []byte) (SignInState, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := m.sessions[string(tokenHash)]
	return SignInState{HasPassword: m.passwords[strings.ToLower(m.people[s.CustomerID].Email)] != "",
		CanSetPassword: m.proved[string(tokenHash)]}, nil
}

// catchMail is a Mailer that keeps what it was asked to send.
type catchMail struct {
	mu   sync.Mutex
	sent []Mail
	err  error
}

func (c *catchMail) Send(_ context.Context, m Mail) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.err != nil {
		return c.err
	}
	c.sent = append(c.sent, m)
	return nil
}

func (c *catchMail) count() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.sent)
}

func (c *catchMail) last(t *testing.T) Mail {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.sent) == 0 {
		t.Fatal("no email was sent")
	}
	return c.sent[len(c.sent)-1]
}

var sixDigits = regexp.MustCompile(`\b[0-9]{6}\b`)

func codeOf(t *testing.T, m Mail) string {
	t.Helper()
	code := sixDigits.FindString(m.Subject)
	if code == "" || !strings.Contains(m.Text, code) || !strings.Contains(m.HTML, code) {
		t.Fatalf("the code is not in the subject, text and HTML alike: %q", m.Subject)
	}
	return code
}

func newMailRig(t *testing.T) (*rig, *catchMail) {
	t.Helper()
	r := newRig(t)
	cm := &catchMail{}
	r.svc.Mailer = cm
	return r, cm
}

func TestCleanEmail(t *testing.T) {
	for _, tc := range []struct {
		in, want string
		ok       bool
	}{
		{"shopper@example.com", "shopper@example.com", true},
		{"  Shopper@Example.com ", "Shopper@Example.com", true},
		{"a.b+tag@mail.example.in", "a.b+tag@mail.example.in", true},
		{"", "", false},
		{"no-at.example.com", "", false},
		{"two@@example.com", "", false},
		{"Name <a@example.com>", "", false},
		{"a@example.com\r\nBcc: x@example.com", "", false},
		{"a@localhost", "", false},
		{"a@.example.com", "", false},
		{"a b@example.com", "", false},
		{strings.Repeat("a", 250) + "@example.com", "", false},
	} {
		got, err := CleanEmail(tc.in)
		if (err == nil) != tc.ok || got != tc.want {
			t.Errorf("CleanEmail(%q) = %q, %v; want %q ok=%v", tc.in, got, err, tc.want, tc.ok)
		}
	}
}

func TestCodeSignUpThenSignIn(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	start, err := r.svc.CodeStart(ctx, " new@example.com ", "/products/ranch-hat", "203.0.113.9")
	if err != nil {
		t.Fatal(err)
	}
	m := cm.last(t)
	if m.To != "new@example.com" {
		t.Fatalf("sent to %q", m.To)
	}
	code := codeOf(t, m)
	done, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: start.FlowSecret, Code: code, UserAgent: "Mozilla/5.0 (iPhone) Safari", Visit: testVisit})
	if err != nil {
		t.Fatal(err)
	}
	if !done.IsNew || done.HasPassword || done.Next != "/products/ranch-hat" || !tokenRe.MatchString(done.Token) {
		t.Fatalf("finished = %+v", done)
	}
	if got := r.mem.events[len(r.mem.events)-1]; got != EventSignedUpCode {
		t.Fatalf("event %q", got)
	}
	// The code works once.
	if _, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: start.FlowSecret, Code: code}); !errors.Is(err, ErrCodeGone) {
		t.Fatalf("second use: %v", err)
	}
	// The next time the same email signs in to the same person, not a new one.
	again, _ := r.svc.CodeStart(ctx, "NEW@example.com", "/", "203.0.113.9")
	done2, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: again.FlowSecret, Code: codeOf(t, cm.last(t))})
	if err != nil || done2.IsNew {
		t.Fatalf("second sign in = %+v, %v", done2, err)
	}
}

func TestCodeOnlyWorksInTheBrowserThatAsked(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	mine, _ := r.svc.CodeStart(ctx, "a@example.com", "/", "203.0.113.9")
	code := codeOf(t, cm.last(t))
	other, _ := r.svc.CodeStart(ctx, "b@example.com", "/", "203.0.113.9")
	if _, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: other.FlowSecret, Code: code}); !errors.Is(err, ErrCodeWrong) {
		t.Fatalf("another browser's code: %v", err)
	}
	if _, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: mine.FlowSecret, Code: code}); err != nil {
		t.Fatalf("own code: %v", err)
	}
}

func TestCodeWrongTriesThenGone(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	start, _ := r.svc.CodeStart(ctx, "a@example.com", "/", "203.0.113.9")
	code := codeOf(t, cm.last(t))
	wrong := "000000"
	if wrong == code {
		wrong = "111111"
	}
	for _, bad := range []string{"", "12345", "1234567", "abcdef"} {
		if _, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: start.FlowSecret, Code: bad}); !errors.Is(err, ErrCodeWrong) {
			t.Fatalf("code %q: %v", bad, err)
		}
	}
	for i := 1; i <= 4; i++ {
		if _, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: start.FlowSecret, Code: wrong}); !errors.Is(err, ErrCodeWrong) {
			t.Fatalf("try %d: %v", i, err)
		}
	}
	if _, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: start.FlowSecret, Code: wrong}); !errors.Is(err, ErrCodeGone) {
		t.Fatalf("fifth wrong try: %v", err)
	}
	if _, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: start.FlowSecret, Code: code}); !errors.Is(err, ErrCodeGone) {
		t.Fatalf("right code after five wrong: %v", err)
	}
}

func TestCodeStartAnswersAlikePastTheHourlyLimit(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	for i := 0; i < 5; i++ {
		got, err := r.svc.CodeStart(ctx, "busy@example.com", "/", "203.0.113.9")
		if err != nil || !tokenRe.MatchString(got.FlowSecret) {
			t.Fatalf("start %d = %+v, %v", i, got, err)
		}
	}
	if n := cm.count(); n != 3 {
		t.Fatalf("sent %d emails, want 3", n)
	}
	// The owner of the email, on their own network, still gets a code.
	if _, err := r.svc.CodeStart(ctx, "busy@example.com", "/", "198.51.100.7"); err != nil || cm.count() != 4 {
		t.Fatalf("own network: sent %d, %v", cm.count(), err)
	}
}

func TestAnUnsentCodeIsTakenBack(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	cm.err = ErrMailFailed
	for i := 0; i < 4; i++ {
		if _, err := r.svc.CodeStart(ctx, "down@example.com", "/", "203.0.113.9"); !errors.Is(err, ErrMailFailed) {
			t.Fatalf("try %d: %v", i, err)
		}
	}
	if len(r.mem.codes) != 0 {
		t.Fatalf("%d unsent codes kept", len(r.mem.codes))
	}
	// Failed sends never used up the limit: once mail works, a code goes.
	cm.err = nil
	if _, err := r.svc.CodeStart(ctx, "down@example.com", "/", "203.0.113.9"); err != nil || cm.count() != 1 {
		t.Fatalf("after mail came back: sent %d, %v", cm.count(), err)
	}
}

func TestNetworkTagKeepsNoAddress(t *testing.T) {
	a, b := NetworkTag("203.0.113.9"), NetworkTag("198.51.100.7")
	// The tag is random hex, so it may hold "203" by chance; an address would need its dots or colons.
	if a == b || len(a) != 32 || strings.ContainsAny(a, ".:") || NetworkTag("203.0.113.9") != a || NetworkTag("") != "" {
		t.Fatalf("tags %q %q", a, b)
	}
}

func TestCodeStartRefusals(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	if _, err := r.svc.CodeStart(ctx, "not an email", "/", "203.0.113.9"); !errors.Is(err, ErrBadEmail) {
		t.Fatalf("bad email: %v", err)
	}
	cm.err = ErrMailFailed
	if _, err := r.svc.CodeStart(ctx, "a@example.com", "/", "203.0.113.9"); !errors.Is(err, ErrMailFailed) {
		t.Fatalf("mail failed: %v", err)
	}
	r.svc.Mailer = nil
	if _, err := r.svc.CodeStart(ctx, "a@example.com", "/", "203.0.113.9"); !errors.Is(err, ErrMailOff) {
		t.Fatalf("no mail: %v", err)
	}
	if r.svc.MailEnabled(ctx) {
		t.Fatal("email sign in shows as open with no way to send")
	}
	// An address a page could be led away with is never kept as where to go next.
	r.svc.Mailer = cm
	cm.err = nil
	start, _ := r.svc.CodeStart(ctx, "c@example.com", "//elsewhere.example", "203.0.113.9")
	done, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: start.FlowSecret, Code: codeOf(t, cm.last(t))})
	if err != nil || done.Next != "/" {
		t.Fatalf("next = %q, %v", done.Next, err)
	}
}

type mapKeys map[string]string

func (m mapKeys) Get(_ context.Context, name string) (string, error) {
	if v, ok := m[name]; ok {
		return v, nil
	}
	return "", errors.New("not set")
}

// On this computer the stand-in catcher wins over keys saved in the development Vault, so a walk never mails anyone.
func TestMailerStandInWinsOverSavedKeys(t *testing.T) {
	ctx := context.Background()
	s := &Service{Secrets: mapKeys{SecretGmailAddress: "shop@example.com", SecretGmailPassword: "app-pass"}}
	if m, err := s.mailer(ctx); err != nil || m != (Gmail{Address: "shop@example.com", AppPassword: "app-pass"}) {
		t.Fatalf("no stand-in: %#v, %v", m, err)
	}
	s.DevMailAddr = "127.0.0.1:8191"
	if m, err := s.mailer(ctx); err != nil || m.(SMTP).Addr != "127.0.0.1:8191" {
		t.Fatalf("stand-in set: %#v, %v", m, err)
	}
}

func TestCodeBlocked(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	r.mem.people["00000000-0000-7000-8000-000000000099"] = Shopper{Email: "blocked@example.com"}
	r.mem.blocked["00000000-0000-7000-8000-000000000099"] = true
	start, _ := r.svc.CodeStart(ctx, "blocked@example.com", "/", "203.0.113.9")
	if _, err := r.svc.CodeFinish(ctx, CodeFinishIn{FlowSecret: start.FlowSecret, Code: codeOf(t, cm.last(t))}); !errors.Is(err, ErrBlocked) {
		t.Fatalf("blocked: %v", err)
	}
}

// signInByCode signs an email in by code and returns the session token.
func signInByCode(t *testing.T, r *rig, cm *catchMail, email string) string {
	t.Helper()
	start, err := r.svc.CodeStart(context.Background(), email, "/", "203.0.113.9")
	if err != nil {
		t.Fatal(err)
	}
	done, err := r.svc.CodeFinish(context.Background(), CodeFinishIn{FlowSecret: start.FlowSecret, Code: codeOf(t, cm.last(t))})
	if err != nil {
		t.Fatal(err)
	}
	return done.Token
}

func TestPasswordSetThenSignIn(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	token := signInByCode(t, r, cm, "pw@example.com")
	me, err := r.svc.Me(ctx, token)
	if err != nil || me.HasPassword || !me.CanSetPass {
		t.Fatalf("me = %+v, %v", me, err)
	}
	for _, weak := range []string{"short", "Password123", "aaaaaaaaaaaa", "pw@example.com", "          x"} {
		if err := r.svc.SetPassword(ctx, token, weak, ""); !errors.Is(err, ErrWeakPass) {
			t.Fatalf("weak password %q: %v", weak, err)
		}
	}
	if err := r.svc.SetPassword(ctx, token, "boots and a felt hat", testVisit); err != nil {
		t.Fatalf("set: %v", err)
	}
	if !strings.HasPrefix(r.mem.passwords["pw@example.com"], "$argon2id$") {
		t.Fatal("the password was not kept as an argon2id hash")
	}
	if got := r.mem.events[len(r.mem.events)-1]; got != EventPasswordSet {
		t.Fatalf("event %q", got)
	}
	got, err := r.svc.PasswordSignIn(ctx, PasswordIn{Email: "PW@example.com", Password: "boots and a felt hat", UserAgent: "Mozilla/5.0 (Macintosh) Chrome/131"})
	if err != nil || !tokenRe.MatchString(got.Token) {
		t.Fatalf("sign in = %+v, %v", got, err)
	}
	// A password sign in does not prove the inbox, so changing the password needs a code first.
	if err := r.svc.SetPassword(ctx, got.Token, "a whole new phrase", ""); !errors.Is(err, ErrNotFresh) {
		t.Fatalf("change after a password sign in: %v", err)
	}
	if err := r.svc.SetPassword(ctx, "not-a-token", "a whole new phrase", ""); !errors.Is(err, ErrSignedOut) {
		t.Fatalf("signed out: %v", err)
	}
}

func TestPasswordAnswersAlike(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	token := signInByCode(t, r, cm, "has@example.com")
	if err := r.svc.SetPassword(ctx, token, "boots and a felt hat", ""); err != nil {
		t.Fatal(err)
	}
	signInByCode(t, r, cm, "nopass@example.com")
	for _, in := range []PasswordIn{
		{Email: "has@example.com", Password: "wrong password here"},
		{Email: "nopass@example.com", Password: "anything at all"},
		{Email: "nobody@example.com", Password: "anything at all"},
		{Email: "not an email", Password: "anything at all"},
		{Email: "has@example.com", Password: ""},
	} {
		if _, err := r.svc.PasswordSignIn(ctx, in); !errors.Is(err, ErrBadLogin) {
			t.Errorf("%s: %v, want the same wrong password answer", in.Email, err)
		}
	}
}

func TestPasswordTooManyTries(t *testing.T) {
	r, cm := newMailRig(t)
	ctx := context.Background()
	token := signInByCode(t, r, cm, "tries@example.com")
	if err := r.svc.SetPassword(ctx, token, "boots and a felt hat", ""); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < passwordTries; i++ {
		if _, err := r.svc.PasswordSignIn(ctx, PasswordIn{Email: "tries@example.com", Password: "wrong guess number"}); !errors.Is(err, ErrBadLogin) {
			t.Fatalf("try %d: %v", i, err)
		}
	}
	if _, err := r.svc.PasswordSignIn(ctx, PasswordIn{Email: "tries@example.com", Password: "boots and a felt hat"}); !errors.Is(err, ErrTooMany) {
		t.Fatalf("right password after too many wrong: %v", err)
	}
}

func TestHashAndCheckPassword(t *testing.T) {
	h, err := HashPassword("boots and a felt hat")
	if err != nil {
		t.Fatal(err)
	}
	h2, _ := HashPassword("boots and a felt hat")
	if h == h2 {
		t.Fatal("two hashes of one password are the same: the salt is not random")
	}
	if ok, err := CheckPassword("boots and a felt hat", h); !ok || err != nil {
		t.Fatalf("right password: %v %v", ok, err)
	}
	if ok, _ := CheckPassword("boots and a felt hat!", h); ok {
		t.Fatal("wrong password matched")
	}
	for _, bad := range []string{"", "plain", "$argon2i$v=19$m=1,t=1,p=1$a$b", "$argon2id$v=19$m=999999999,t=1,p=1$YQ$YQ"} {
		if _, err := CheckPassword("x", bad); err == nil {
			t.Errorf("hash %q was read", bad)
		}
	}
}

func TestGooglePhoto(t *testing.T) {
	for in, want := range map[string]string{
		"https://lh3.googleusercontent.com/a/abc=s96-c": "https://lh3.googleusercontent.com/a/abc=s96-c",
		"http://lh3.googleusercontent.com/a/abc":        "",
		"https://evil.example/a.png":                    "",
		"https://googleusercontent.com.evil.example/a":  "",
		"https://user@lh3.googleusercontent.com/a":      "",
		"https://lh3.googleusercontent.com:444/a":       "",
		"javascript:alert(1)":                           "",
		"":                                              "",
	} {
		if got := GooglePhoto(in); got != want {
			t.Errorf("GooglePhoto(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestGoogleSignInKeepsThePhoto(t *testing.T) {
	r := newRig(t)
	r.google.Auto.Picture = "https://lh3.googleusercontent.com/a/test=s96-c"
	if _, err := r.signIn(t, "/", ""); err != nil {
		t.Fatal(err)
	}
	if got := r.mem.signIns[len(r.mem.signIns)-1].Photo; got != "https://lh3.googleusercontent.com/a/test=s96-c" {
		t.Fatalf("photo %q", got)
	}
}

func TestCodeMailWords(t *testing.T) {
	m := codeMail("a@example.com", "482913")
	if m.Subject != "Your NORAVÉ code: 482913" {
		t.Fatalf("subject %q", m.Subject)
	}
	for _, part := range []string{m.Text, m.HTML} {
		for _, want := range []string{"NORAVÉ", "Good to see you.", "482913", "ten minutes", "The House of Western Couture"} {
			if !strings.Contains(part, want) {
				t.Errorf("email lacks %q", want)
			}
		}
		if strings.Contains(part, "—") || strings.Contains(part, "--") {
			t.Error("email has a dash the store never uses")
		}
	}
}

func TestSendThroughSMTPToTheStandInInbox(t *testing.T) {
	told := make(chan string, 1)
	inbox := &fakemail.Inbox{OnMail: func(m fakemail.Message) { told <- m.Subject }}
	l, err := (&net.ListenConfig{}).Listen(context.Background(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	go func() { _ = inbox.Serve(ctx, l) }()
	sender := SMTP{Addr: l.Addr().String(), From: "NORAVE <codes@norave.localhost>"}
	if err := sender.Send(ctx, codeMail("shopper@example.com", "482913")); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(2 * time.Second)
	for len(inbox.Messages()) == 0 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	got := inbox.Messages()
	if len(got) != 1 || got[0].To != "shopper@example.com" || got[0].Subject != "Your NORAVÉ code: 482913" || !strings.Contains(got[0].Text, "482913") {
		t.Fatalf("inbox = %+v", got)
	}
	// The stand-in's terminal line is told about each email it keeps.
	select {
	case s := <-told:
		if s != "Your NORAVÉ code: 482913" {
			t.Fatalf("told %q", s)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("OnMail was never called")
	}
}

func TestBuildMessageRefusesHeaderTricks(t *testing.T) {
	if _, err := buildMessage("NORAVE <a@example.com>", Mail{To: "a@example.com\r\nBcc: b@example.com", Subject: "x"}); err == nil {
		t.Fatal("a line break in the address was taken")
	}
	if _, err := buildMessage("NORAVE <a@example.com>", Mail{To: "a@example.com", Subject: "x\nBcc: b@example.com"}); err == nil {
		t.Fatal("a line break in the subject was taken")
	}
}

func TestSenderNameWithAccentIsEncoded(t *testing.T) {
	msg, err := buildMessage("NORAVÉ <a@example.com>", Mail{To: "b@example.com", Subject: "x"})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(msg), "From: =?utf-8?q?NORAV=C3=89?= <a@example.com>\r\n") {
		t.Fatalf("sender header not encoded:\n%s", msg)
	}
}

// The On its way email carries the invoice (13c-3): the text and HTML stay one choice, the PDF comes whole beside them.
func TestBuildMessageAttachesFiles(t *testing.T) {
	pdf := bytes.Repeat([]byte("%PDF-1.4 invoice "), 40)
	msg, err := buildMessage("NORAVÉ <a@example.com>", Mail{To: "b@example.com", Subject: "On its way", Text: "Hello", HTML: "<p>Hello</p>",
		Files: []File{{Name: "Invoice-NRV-26-27-00001.pdf", Type: "application/pdf", Data: pdf}}})
	if err != nil {
		t.Fatal(err)
	}
	m, err := mail.ReadMessage(bytes.NewReader(msg))
	if err != nil {
		t.Fatal(err)
	}
	mt, params, err := mime.ParseMediaType(m.Header.Get("Content-Type"))
	if err != nil || mt != "multipart/mixed" {
		t.Fatalf("content type %q %v", mt, err)
	}
	r := multipart.NewReader(m.Body, params["boundary"])
	first, err := r.NextPart()
	if err != nil || !strings.HasPrefix(first.Header.Get("Content-Type"), "multipart/alternative") {
		t.Fatalf("first part %v %v", first, err)
	}
	file, err := r.NextPart()
	if err != nil {
		t.Fatal(err)
	}
	if file.FileName() != "Invoice-NRV-26-27-00001.pdf" {
		t.Fatalf("file name %q", file.FileName())
	}
	got, err := io.ReadAll(base64.NewDecoder(base64.StdEncoding, file))
	if err != nil || !bytes.Equal(got, pdf) {
		t.Fatalf("file came out different: %v", err)
	}
	if _, err := r.NextPart(); !errors.Is(err, io.EOF) {
		t.Fatalf("more parts than the file: %v", err)
	}
	if _, err := buildMessage("x <a@example.com>", Mail{To: "b@example.com", Subject: "x", Files: []File{{Name: "a\".pdf\r\nX: y", Type: "application/pdf"}}}); err == nil {
		t.Fatal("a file name with a line break was taken")
	}
}

type captureTrip struct{ body []byte }

func (c *captureTrip) RoundTrip(r *http.Request) (*http.Response, error) {
	c.body, _ = io.ReadAll(r.Body)
	return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"id":"x"}`)), Header: http.Header{}}, nil
}

// Resend gets the invoice as an attachment with its name, type and the file in base64, the way its API takes it.
func TestResendSendsFiles(t *testing.T) {
	trip := &captureTrip{}
	pdf := []byte("%PDF-1.4 invoice")
	r := Resend{APIKey: "k", From: "NORAVÉ <orders@example.com>", HTTP: &http.Client{Transport: trip}}
	if err := r.Send(context.Background(), Mail{To: "b@example.com", Subject: "On its way", Text: "t", HTML: "h",
		Files: []File{{Name: "Invoice-NRV-26-27-00001.pdf", Type: "application/pdf", Data: pdf}}}); err != nil {
		t.Fatal(err)
	}
	var got struct {
		Attachments []struct {
			Filename    string `json:"filename"`
			Content     string `json:"content"`
			ContentType string `json:"content_type"`
		} `json:"attachments"`
	}
	if err := json.Unmarshal(trip.body, &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Attachments) != 1 || got.Attachments[0].Filename != "Invoice-NRV-26-27-00001.pdf" || got.Attachments[0].ContentType != "application/pdf" ||
		got.Attachments[0].Content != base64.StdEncoding.EncodeToString(pdf) {
		t.Fatalf("attachments sent: %s", trip.body)
	}
	trip.body = nil
	_ = r.Send(context.Background(), Mail{To: "b@example.com", Subject: "Code"})
	if strings.Contains(string(trip.body), "attachments") {
		t.Fatalf("an email without files sent attachments: %s", trip.body)
	}
}
