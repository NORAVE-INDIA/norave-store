package account

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"math/big"
	"net/mail"
	"regexp"
	"strings"
)

// Refusals for sign in by email code and by password.
var (
	ErrBadEmail   = errors.New("not an email address")
	ErrCodeWrong  = errors.New("code does not match")
	ErrBadLogin   = errors.New("email and password do not match")
	ErrTooMany    = errors.New("too many wrong tries")
	ErrWeakPass   = errors.New("password too short or too common")
	ErrNotFresh   = errors.New("the inbox must be proved again first")
	ErrCodeGone   = errors.New("code ran out, was used, or had too many wrong tries")
	errCodeResult = errors.New("unknown code result")
)

// Event names for the new ways in. None holds a name or an email.
const (
	EventSignedUpCode     = "account_signed_up_code"
	EventSignedInCode     = "account_signed_in_code"
	EventSignedInPassword = "account_signed_in_password"
	EventPasswordSet      = "account_password_set"
)

var codeRe = regexp.MustCompile(`^[0-9]{6}$`)

// CodeHash is how a code is kept: SHA-256 of the browser's flow secret and the code, so a code only works in the
// browser that asked for it and the table alone cannot be searched for codes.
func CodeHash(secret, code string) []byte {
	h := sha256.Sum256([]byte(secret + ":" + code))
	return h[:]
}

// CleanEmail is an email address as typed, trimmed, or ErrBadEmail. Only a bare address is taken: no name, no
// angle brackets, no spaces, and nothing a mail header could be bent with.
func CleanEmail(raw string) (string, error) {
	e := strings.TrimSpace(raw)
	if len(e) < 3 || len(e) > 254 || strings.ContainsAny(e, " \t\r\n<>,;\"()") || strings.Count(e, "@") != 1 {
		return "", ErrBadEmail
	}
	a, err := mail.ParseAddress(e)
	if err != nil || a.Address != e || a.Name != "" {
		return "", ErrBadEmail
	}
	local, domain, _ := strings.Cut(e, "@")
	if local == "" || !strings.Contains(domain, ".") || strings.HasPrefix(domain, ".") || strings.HasSuffix(domain, ".") {
		return "", ErrBadEmail
	}
	return e, nil
}

// netKey makes the network tags. It is made when the store starts and never kept, so the tags kept for the limits
// cannot be turned back into addresses.
var netKey = func() []byte {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return b
}()

// NetworkTag is a one way tag for the shopper's network, so the limits can tell networks apart without keeping an
// address.
func NetworkTag(network string) string {
	if network == "" {
		return ""
	}
	m := hmac.New(sha256.New, netKey)
	m.Write([]byte(network))
	return hex.EncodeToString(m.Sum(nil))[:32]
}

// randomCode is six random digits.
func randomCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", fmt.Errorf("make code: %w", err)
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

// CodeStarted is the secret the browser keeps (in an HttpOnly cookie) until the shopper types the code.
type CodeStarted struct {
	FlowSecret string `json:"flow"`
}

// CodeStart sends a sign in code to an email. Every email is treated alike, account or not, so the answer never says
// whether the email has an account. Past 3 codes an hour for one email from one network (or 10 from anywhere)
// nothing more is sent, and the answer still reads the same. A code whose email failed is taken back.
func (s *Service) CodeStart(ctx context.Context, rawEmail, next, network string) (CodeStarted, error) {
	email, err := CleanEmail(rawEmail)
	if err != nil {
		return CodeStarted{}, err
	}
	m, err := s.mailer(ctx)
	if err != nil {
		return CodeStarted{}, err
	}
	secret, err := randomToken()
	if err != nil {
		return CodeStarted{}, err
	}
	code, err := randomCode()
	if err != nil {
		return CodeStarted{}, err
	}
	send, err := s.Store.PutEmailCode(ctx, HashToken(secret), email, CodeHash(secret, code), SafeNext(next), NetworkTag(network))
	if err != nil {
		return CodeStarted{}, fmt.Errorf("keep sign in code: %w", err)
	}
	if !send {
		slog.InfoContext(ctx, "Sign in code not sent: three already went to this email in the last hour")
		return CodeStarted{FlowSecret: secret}, nil
	}
	if err := m.Send(ctx, codeMail(email, code)); err != nil {
		slog.WarnContext(ctx, "Sign in code email failed", "err", err)
		// Not sent, so it does not count towards the limits and cannot be used.
		if derr := s.Store.DropEmailCode(context.WithoutCancel(ctx), HashToken(secret)); derr != nil {
			slog.WarnContext(ctx, "Could not take back an unsent code", "err", derr)
		}
		return CodeStarted{}, ErrMailFailed
	}
	slog.InfoContext(ctx, "Sign in code sent")
	return CodeStarted{FlowSecret: secret}, nil
}

// codeMail is the email with the code: quiet, warm and brief, in the house's black and white. Every email reads the
// same, account or not, so it never says whether one exists. The code is in the subject too, so a phone shows it in
// the notification. Email cannot use the store's theme tokens, so its colours are the brand's own: ink #000000 and
// subtext grey #7a7a7a.
func codeMail(to, code string) Mail {
	return codeMailWith(to, code, "Here is your code to continue.", "If you did not ask for this code, there is nothing you need to do. No one can sign in without it.")
}

// codeMailWith is the code email in the house look: lede says what the code is for, safe why ignoring it is safe.
func codeMailWith(to, code, lede, safe string) Mail {
	subject := "Your NORAVÉ code: " + code
	text := "◆\nNORAVÉ\n\n" +
		"Good to see you.\n\n" +
		lede + "\n\n" +
		"    " + code + "\n\n" +
		"Enter it on the page you came from. It is for you alone, works once, and stays valid for ten minutes.\n\n" +
		safe + "\n\n" +
		"With warm regards,\n" +
		"NORAVÉ\n" +
		"The House of Western Couture\n"
	c := html.EscapeString(code)
	const sans = `font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;`
	body := `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
		`<meta name="color-scheme" content="light"><title>` + html.EscapeString(subject) + `</title></head>` +
		`<body style="margin:0;padding:0;background:#ffffff;color:#000000">` +
		`<div style="max-width:480px;margin:0 auto;padding:48px 24px;font-family:Georgia,'Times New Roman',serif">` +
		// The store's lockup: a small solid diamond above the wordmark. Text, not an image, so it shows even when the
		// inbox holds back pictures. The left padding balances the tracking after the last letter.
		`<p style="margin:0 0 10px;text-align:center;font-size:10px;line-height:1">&#9670;</p>` +
		`<p style="margin:0 0 40px;padding-left:0.42em;text-align:center;font-size:15px;letter-spacing:0.42em">NORAVÉ</p>` +
		`<div style="border-top:1px solid #000000;width:32px;margin:0 auto 40px"></div>` +
		`<p style="margin:0 0 12px;font-size:22px;font-style:italic;text-align:center">Good to see you.</p>` +
		`<p style="margin:0 0 28px;` + sans + `font-size:14px;line-height:1.7;color:#7a7a7a;text-align:center">` + html.EscapeString(lede) + `</p>` +
		`<p style="margin:0 0 28px;` + sans + `font-size:34px;font-weight:300;letter-spacing:0.32em;font-variant-numeric:lining-nums tabular-nums;text-align:center">` + c + `</p>` +
		`<p style="margin:0 0 12px;` + sans + `font-size:14px;line-height:1.7;color:#000000;text-align:center">Enter it on the page you came from. It is for you alone, works once, and stays valid for ten minutes.</p>` +
		`<p style="margin:0 0 48px;` + sans + `font-size:13px;line-height:1.7;color:#7a7a7a;text-align:center">` + html.EscapeString(safe) + `</p>` +
		`<div style="border-top:1px solid #e5e5e5;margin:0 0 24px"></div>` +
		`<p style="margin:0;` + sans + `font-size:12px;line-height:1.7;color:#7a7a7a;text-align:center">With warm regards,<br>NORAVÉ, The House of Western Couture</p>` +
		`</div></body></html>`
	return Mail{To: to, Subject: subject, Text: text, HTML: body}
}

// CodeFinishIn is the code the shopper typed, with what the website knows about the browser.
type CodeFinishIn struct {
	FlowSecret string
	Code       string
	OldToken   string
	UserAgent  string
	Visit      string
}

// CodeFinished is the new session, where to go next, whether the account was just made, and whether it has a
// password (if not, the page offers to set one).
type CodeFinished struct {
	Token       string `json:"token"`
	Next        string `json:"next"`
	IsNew       bool   `json:"is_new"`
	HasPassword bool   `json:"has_password"`
}

// CodeFinish signs in with the code. A wrong code uses one of 5 tries; after that, or after 10 minutes, the code is
// gone and a new one is needed.
func (s *Service) CodeFinish(ctx context.Context, in CodeFinishIn) (CodeFinished, error) {
	if !tokenRe.MatchString(in.FlowSecret) {
		return CodeFinished{}, ErrCodeGone
	}
	code := strings.TrimSpace(in.Code)
	if !codeRe.MatchString(code) {
		return CodeFinished{}, ErrCodeWrong
	}
	token, err := randomToken()
	if err != nil {
		return CodeFinished{}, err
	}
	visit := s.knownVisit(ctx, in.Visit)
	var old []byte
	if tokenRe.MatchString(in.OldToken) {
		old = HashToken(in.OldToken)
	}
	got, err := s.Store.SignInEmailCode(ctx, CodeSignIn{SecretHash: HashToken(in.FlowSecret), CodeHash: CodeHash(in.FlowSecret, code),
		TokenHash: HashToken(token), OldHash: old, Device: DeviceName(in.UserAgent), Visit: visit})
	if err != nil {
		return CodeFinished{}, fmt.Errorf("sign in with code: %w", err)
	}
	switch got.Result {
	case "ok":
	case "wrong":
		return CodeFinished{}, ErrCodeWrong
	case "expired":
		return CodeFinished{}, ErrCodeGone
	case "blocked":
		return CodeFinished{}, ErrBlocked
	default:
		return CodeFinished{}, fmt.Errorf("%w: %q", errCodeResult, got.Result)
	}
	event := EventSignedInCode
	if got.IsNew {
		event = EventSignedUpCode
	}
	s.event(ctx, visit, event, "/sign-in")
	slog.InfoContext(ctx, "Shopper signed in with an email code", "new_account", got.IsNew)
	return CodeFinished{Token: token, Next: SafeNext(got.Next), IsNew: got.IsNew, HasPassword: got.HasPassword}, nil
}
