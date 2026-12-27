// Package account is shopper accounts with Google sign in (S8b). An account is the same person row Notify me
// makes, with a Google sign in attached. Sessions, sign ins and sign in flows live behind the guarded database
// functions of migration 00008; every shopper action goes through the hash of the shopper's own session token.
package account

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/oauth2"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Refusals the website turns into plain words.
var (
	ErrOff          = errors.New("sign in is not set up")
	ErrBadRequest   = errors.New("bad request")
	ErrNotOnList    = errors.New("not on that list")
	ErrFlowGone     = errors.New("sign in flow is gone")
	ErrUnverified   = errors.New("google has not verified this email")
	ErrBlocked      = errors.New("sign in is blocked for this person")
	ErrEmailTaken   = errors.New("email belongs to another sign in")
	ErrSignedOut    = errors.New("not signed in")
	ErrWrongEmail   = errors.New("typed email does not match the account")
	errNoSuchFlow   = errors.New("no such flow")
	errNoSession    = errors.New("no such session")
	errNoSuchPerson = errors.New("no such person")
)

// Secret names Mission Control saves under Integrations, Google sign in (integration key + "_" + field key).
const (
	SecretClientID     = "google_signin_client_id"
	SecretClientSecret = "google_signin_client_secret"
)

// Event names on the shopper's visit, for Live and the visit timeline. None holds a name or an email.
const (
	EventSignedUp  = "account_signed_up"
	EventSignedIn  = "account_signed_in"
	EventSignedOut = "account_signed_out"
	EventDeleted   = "account_deleted"
)

var (
	tokenRe = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
	uuidRe  = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

// Flow is a sign in that went to Google.
type Flow struct {
	State, Nonce, Verifier, Next string
}

// SignIn is what the database needs to sign a shopper in.
type SignIn struct {
	Subject, Email, Name string
	Photo                string // Google's profile photo address, "" when none or not Google's
	TokenHash, OldHash   []byte // OldHash is nil when the browser had no session
	Device               string
	Visit                string // "" when the visit is unknown
}

// SignedIn is the person signed in, and whether the account was just made or linked to a Notify me person.
type SignedIn struct {
	CustomerID string
	IsNew      bool
	Linked     bool
}

// Session is a live session and whose it is.
type Session struct {
	CustomerID string
	SessionID  string
}

// ListJoin is one Notify me list the shopper is on. Slug is "" when the piece or collection is no longer on the store.
type ListJoin struct {
	ID       string    `json:"id"`
	Kind     string    `json:"kind"`
	Slug     string    `json:"slug"`
	Name     string    `json:"name"`
	JoinedAt time.Time `json:"joined_at"`
}

// Shopper is what the account page shows about the person.
type Shopper struct {
	Name        string `json:"name"`
	Email       string `json:"email"`
	BatchEmails bool   `json:"batch_emails"`
	// Offers: the shopper's yes to emails about offers (Phase 6a), off until ticked.
	OffersEmails bool `json:"offers_emails"`
	// ReviewEmails: the shopper's yes to review requests (Phase 8d), on until they say no.
	ReviewEmails bool       `json:"review_emails"`
	SignedUpAt   *time.Time `json:"signed_up_at"`
	Photo        string     `json:"photo"`        // Google's profile photo address, "" for none
	HasPassword  bool       `json:"has_password"` // a password is set
	CanSetPass   bool       `json:"can_set_password"`
	// NeedsName: no name yet, so the welcome comes before anything else (onboarding).
	NeedsName bool    `json:"needs_name"`
	Profile   Profile `json:"profile"`
}

// CodeSignIn is what the database needs to sign in with an email code.
type CodeSignIn struct {
	SecretHash, CodeHash []byte
	TokenHash, OldHash   []byte
	Device               string
	Visit                string
}

// CodeSignedIn is how a code sign in ended: ok, wrong, expired or blocked, and on ok who and where to.
type CodeSignedIn struct {
	Result      string
	CustomerID  string
	IsNew       bool
	Next        string
	HasPassword bool
}

// PasswordLook is a person's stored password hash ("" when none) and the tries before this one in 15 minutes.
type PasswordLook struct {
	Hash        string
	RecentTries int
}

// PasswordSignInRow is what the database needs to sign in with a checked password.
type PasswordSignInRow struct {
	Email, Hash        string
	TokenHash, OldHash []byte
	Device             string
	Visit              string
}

// SignInState is whether a password is set, and whether this browser may set one now.
type SignInState struct {
	HasPassword, CanSetPassword bool
}

// Device is one browser the shopper is signed in on.
type Device struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	SignedInAt time.Time `json:"signed_in_at"`
	LastSeenAt time.Time `json:"last_seen_at"`
	Current    bool      `json:"current"`
}

// Store is the database side, one method per guarded function.
type Store interface {
	PutAuthFlow(ctx context.Context, secretHash []byte, f Flow) error
	TakeAuthFlow(ctx context.Context, secretHash []byte) (Flow, error) // errNoSuchFlow when gone or run out
	SignInGoogle(ctx context.Context, in SignIn) (SignedIn, error)     // ErrBlocked, ErrEmailTaken
	SessionShopper(ctx context.Context, tokenHash []byte) (Session, error)
	Shopper(ctx context.Context, customerID string) (Shopper, error)
	// Lists are the person's Notify me lists, newest first (S8b-3).
	Lists(ctx context.Context, customerID string) ([]ListJoin, error)
	// Leave takes the person off one list; false when that join is not theirs or is gone.
	Leave(ctx context.Context, customerID, joinID string) (bool, error)
	Devices(ctx context.Context, tokenHash []byte) ([]Device, error)
	SignOut(ctx context.Context, tokenHash []byte, sessionID string, all bool) (int, error)
	Update(ctx context.Context, tokenHash []byte, name *string, choice Choice) (bool, error)
	Delete(ctx context.Context, tokenHash []byte, email string) (string, error)
	VisitKnown(ctx context.Context, visit string) (bool, error)
	AddEvent(ctx context.Context, visit, name, path string, at time.Time) error
	// Email codes and passwords (migration 00009).
	PutEmailCode(ctx context.Context, secretHash []byte, email string, codeHash []byte, next, network string) (bool, error)
	DropEmailCode(ctx context.Context, secretHash []byte) error
	SignInEmailCode(ctx context.Context, in CodeSignIn) (CodeSignedIn, error)
	PasswordTry(ctx context.Context, email, network string) (PasswordLook, error)
	SignInPassword(ctx context.Context, in PasswordSignInRow) (string, error)
	SetPassword(ctx context.Context, tokenHash []byte, hash string) (string, error)
	SignInState(ctx context.Context, tokenHash []byte) (SignInState, error)
	// Your sizes (Phase 4, step 4b).
	ShopperSizes(ctx context.Context, customerID string) (map[string]string, error)
	SaveSize(ctx context.Context, customerID, kind, size string) error
	ForgetSize(ctx context.Context, customerID, kind string) error
	SizeChoices(ctx context.Context) (map[string][]string, error)
	// Saved pieces (Phase 4, step 4c).
	SavedPieces(ctx context.Context, customerID string) ([]dbq.SavedPieceIDsRow, error)
	CountSaved(ctx context.Context, customerID string) (int, error)
	SaveProduct(ctx context.Context, customerID string, productID pgtype.UUID) error
	Unsave(ctx context.Context, customerID string, productID pgtype.UUID) error
	LiveProductID(ctx context.Context, slug string) (pgtype.UUID, error)
	// Codes kept for the shopper alone (Phase 7).
	KeptCodes(ctx context.Context, customerID string) ([]dbq.CodesKeptForRow, error)
	// The name and profile (onboarding, migration 00055). HasName is errNoSuchPerson for a person who is gone.
	HasName(ctx context.Context, customerID string) (bool, error)
	Profile(ctx context.Context, customerID string) (Profile, error)
	SaveAbout(ctx context.Context, customerID string, a About) error
	SavePicture(ctx context.Context, customerID, picture string) error
	SavePhoto(ctx context.Context, customerID string, photo []byte) error
	Photo(ctx context.Context, customerID string) ([]byte, error) // ErrNoPhoto when none
	// The store on a Home Screen (HS5): the kinds of device it is opened on as an app.
	SaveHomeApp(ctx context.Context, customerID, system string) error
	HomeAppSystems(ctx context.Context, customerID string) ([]string, error)
}

// KeySource reads a saved integration key (storesecrets.Reader). ErrNotSet-like errors mean not saved.
type KeySource interface {
	Get(ctx context.Context, name string) (string, error)
}

// Service is the account rules.
type Service struct {
	Store       Store
	Google      Google
	Secrets     KeySource // nil when STORE_SECRETS_KEY is not set
	DevKeys     Keys      // development only fallback (GOOGLE_OAUTH_CLIENT_ID and _SECRET)
	DevMailAddr string    // development only: the stand-in mail catcher (go run ./cmd/devmail)
	Mailer      Mailer    // tests only: sends instead of Resend, Gmail or the mail catcher
	HTTP        *http.Client
	Now         func() time.Time
	// Cards reads live products as the store's cards, for Saved pieces (Phase 4); the catalog service's Cards.
	Cards func(ctx context.Context, ids []pgtype.UUID) (map[pgtype.UUID]catalog.Card, error)
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// HashToken is how a session token or flow secret is kept: its SHA-256.
func HashToken(t string) []byte {
	h := sha256.Sum256([]byte(t))
	return h[:]
}

// randomToken is 32 random bytes as 43 characters of URL safe base64.
func randomToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("make random token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// keys are the sign in keys: Mission Control's first, then the development fallback.
func (s *Service) keys(ctx context.Context) (Keys, error) {
	if s.Secrets != nil {
		id, errID := s.Secrets.Get(ctx, SecretClientID)
		secret, errSecret := s.Secrets.Get(ctx, SecretClientSecret)
		if errID == nil && errSecret == nil && id != "" && secret != "" {
			return Keys{ClientID: id, ClientSecret: secret}, nil
		}
	}
	if s.DevKeys.ClientID != "" && s.DevKeys.ClientSecret != "" {
		return s.DevKeys, nil
	}
	return Keys{}, ErrOff
}

// Enabled says whether sign in works now (the keys are saved).
func (s *Service) Enabled(ctx context.Context) bool {
	_, err := s.keys(ctx)
	return err == nil
}

// SafeNext keeps a return address only when it is a path on this store, never another site, the sign in routes
// or the website's own API. Anything else is the home page. Encoded slashes, backslashes and line breaks are
// refused too, so a page that decodes the address before using it cannot be led to another site.
func SafeNext(next string) string {
	if next == "" || len(next) > 300 || next[0] != '/' || strings.HasPrefix(next, "//") || strings.ContainsAny(next, "\\") {
		return "/"
	}
	low := strings.ToLower(next)
	for _, bad := range []string{"%2f", "%5c", "%0a", "%0d", "%00", "%09"} {
		if strings.Contains(low, bad) {
			return "/"
		}
	}
	for _, r := range next {
		if r < 0x20 || r == 0x7f {
			return "/"
		}
	}
	for _, p := range []string{"/auth", "/api", "/sign-in"} {
		if next == p || strings.HasPrefix(next, p+"/") || strings.HasPrefix(next, p+"?") {
			return "/"
		}
	}
	return next
}

// Started is where to send the shopper, and the secret their browser keeps until Google sends them back.
type Started struct {
	URL        string `json:"url"`
	FlowSecret string `json:"flow"`
}

// Start begins a sign in: a one use flow kept for 10 minutes, and Google's address with its state, nonce and PKCE
// challenge.
func (s *Service) Start(ctx context.Context, next string) (Started, error) {
	keys, err := s.keys(ctx)
	if err != nil {
		return Started{}, err
	}
	state, err := randomToken()
	if err != nil {
		return Started{}, err
	}
	nonce, err := randomToken()
	if err != nil {
		return Started{}, err
	}
	secret, err := randomToken()
	if err != nil {
		return Started{}, err
	}
	verifier := oauth2.GenerateVerifier()
	f := Flow{State: state, Nonce: nonce, Verifier: verifier, Next: SafeNext(next)}
	if err := s.Store.PutAuthFlow(ctx, HashToken(secret), f); err != nil {
		return Started{}, fmt.Errorf("keep sign in flow: %w", err)
	}
	u, err := s.Google.AuthURL(ctx, keys, state, nonce, verifier)
	if err != nil {
		return Started{}, err
	}
	return Started{URL: u, FlowSecret: secret}, nil
}

// FinishIn is Google's answer as the browser brought it back, with what the website knows about the browser.
type FinishIn struct {
	FlowSecret string
	Code       string
	State      string
	OldToken   string // the session this browser had, ended by the new sign in
	UserAgent  string // turned into a short device name, never kept itself
	Visit      string
}

// Finished is the new session's token (kept only in the browser's HttpOnly cookie), where to go next, and whether
// the account was just made.
type Finished struct {
	Token string `json:"token"`
	Next  string `json:"next"`
	IsNew bool   `json:"is_new"`
}

// Finish completes a sign in: the flow is taken once and its state must match, Google's answer must pass every
// check and carry an email Google has verified, then the database signs the person in.
func (s *Service) Finish(ctx context.Context, in FinishIn) (Finished, error) {
	if !tokenRe.MatchString(in.FlowSecret) || in.Code == "" || len(in.Code) > 1024 || in.State == "" || len(in.State) > 128 {
		return Finished{}, ErrFlowGone
	}
	keys, err := s.keys(ctx)
	if err != nil {
		return Finished{}, err
	}
	f, err := s.Store.TakeAuthFlow(ctx, HashToken(in.FlowSecret))
	if errors.Is(err, errNoSuchFlow) {
		return Finished{}, ErrFlowGone
	}
	if err != nil {
		return Finished{}, fmt.Errorf("take sign in flow: %w", err)
	}
	if subtle.ConstantTimeCompare([]byte(in.State), []byte(f.State)) != 1 {
		return Finished{}, ErrFlowGone
	}
	c, err := s.Google.Exchange(ctx, keys, in.Code, f.Verifier, f.Nonce)
	if err != nil {
		slog.WarnContext(ctx, "Google sign in answer refused", "err", err)
		return Finished{}, err
	}
	email := strings.TrimSpace(c.Email)
	if !c.EmailVerified || email == "" || len(email) > 254 || c.Subject == "" || len(c.Subject) > 255 {
		return Finished{}, ErrUnverified
	}
	token, err := randomToken()
	if err != nil {
		return Finished{}, err
	}
	visit := s.knownVisit(ctx, in.Visit)
	var old []byte
	if tokenRe.MatchString(in.OldToken) {
		old = HashToken(in.OldToken)
	}
	got, err := s.Store.SignInGoogle(ctx, SignIn{Subject: c.Subject, Email: email, Name: CleanName(c.Name), Photo: GooglePhoto(c.Picture),
		TokenHash: HashToken(token), OldHash: old, Device: DeviceName(in.UserAgent), Visit: visit})
	if err != nil {
		return Finished{}, err
	}
	event := EventSignedIn
	if got.IsNew {
		event = EventSignedUp
	}
	s.event(ctx, visit, event, "/sign-in")
	slog.InfoContext(ctx, "Shopper signed in with Google", "new_account", got.IsNew, "linked_notify_me", got.Linked)
	return Finished{Token: token, Next: SafeNext(f.Next), IsNew: got.IsNew}, nil
}

// knownVisit keeps a visit only when the store counted it.
func (s *Service) knownVisit(ctx context.Context, visit string) string {
	if !uuidRe.MatchString(visit) {
		return ""
	}
	ok, err := s.Store.VisitKnown(ctx, visit)
	if err != nil || !ok {
		return ""
	}
	return visit
}

// event writes an account event on the visit. Losing one never fails what the shopper did.
func (s *Service) event(ctx context.Context, visit, name, path string) {
	if visit == "" {
		return
	}
	if err := s.Store.AddEvent(ctx, visit, name, path, s.now()); err != nil {
		slog.WarnContext(ctx, "Could not record an account event", "event", name, "err", err)
	}
}

// session is the live session behind a token.
func (s *Service) session(ctx context.Context, token string) (Session, error) {
	if !tokenRe.MatchString(token) {
		return Session{}, ErrSignedOut
	}
	ses, err := s.Store.SessionShopper(ctx, HashToken(token))
	if errors.Is(err, errNoSession) {
		return Session{}, ErrSignedOut
	}
	if err != nil {
		return Session{}, fmt.Errorf("read session: %w", err)
	}
	return ses, nil
}

// Who is the person a session token belongs to, for the bag and Notify me. ErrSignedOut when none.
func (s *Service) Who(ctx context.Context, token string) (string, error) {
	ses, err := s.session(ctx, token)
	if err != nil {
		return "", err
	}
	return ses.CustomerID, nil
}

// Me is the account page's details.
func (s *Service) Me(ctx context.Context, token string) (Shopper, error) {
	ses, err := s.session(ctx, token)
	if err != nil {
		return Shopper{}, err
	}
	me, err := s.Store.Shopper(ctx, ses.CustomerID)
	if errors.Is(err, errNoSuchPerson) {
		return Shopper{}, ErrSignedOut
	}
	if err != nil {
		return Shopper{}, err
	}
	st, err := s.Store.SignInState(ctx, HashToken(token))
	if err != nil {
		return Shopper{}, fmt.Errorf("read sign in state: %w", err)
	}
	me.HasPassword, me.CanSetPass = st.HasPassword, st.CanSetPassword
	me.NeedsName = !NameOK(me.Name)
	if me.Profile, err = s.Store.Profile(ctx, ses.CustomerID); err != nil {
		return Shopper{}, fmt.Errorf("read the profile: %w", err)
	}
	return me, nil
}

// GooglePhoto keeps a profile photo address only when it is Google's own (https, on googleusercontent.com), so the
// store's image server never fetches from anywhere else. Anything else is no photo.
func GooglePhoto(raw string) string {
	if raw == "" || len(raw) > 500 {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" {
		return ""
	}
	if h := strings.ToLower(u.Hostname()); h != "googleusercontent.com" && !strings.HasSuffix(h, ".googleusercontent.com") {
		return ""
	}
	return u.String()
}

// Lists are the Notify me lists the signed in shopper is on.
func (s *Service) Lists(ctx context.Context, token string) ([]ListJoin, error) {
	ses, err := s.named(ctx, token)
	if err != nil {
		return nil, err
	}
	return s.Store.Lists(ctx, ses.CustomerID)
}

// Leave takes the signed in shopper off one of their lists.
func (s *Service) Leave(ctx context.Context, token, joinID string) error {
	if !uuidRe.MatchString(joinID) {
		return ErrBadRequest
	}
	ses, err := s.named(ctx, token)
	if err != nil {
		return err
	}
	left, err := s.Store.Leave(ctx, ses.CustomerID, joinID)
	if err != nil {
		return err
	}
	if !left {
		return ErrNotOnList
	}
	slog.InfoContext(ctx, "A shopper left a list")
	return nil
}

// Devices lists the browsers the shopper is signed in on.
func (s *Service) Devices(ctx context.Context, token string) ([]Device, error) {
	if _, err := s.session(ctx, token); err != nil {
		return nil, err
	}
	return s.Store.Devices(ctx, HashToken(token))
}

// SignOut ends this session, one other device (deviceID), or every session (all).
func (s *Service) SignOut(ctx context.Context, token, deviceID string, all bool, visit string) (int, error) {
	if !tokenRe.MatchString(token) {
		return 0, nil
	}
	if deviceID != "" && !uuidRe.MatchString(deviceID) {
		return 0, ErrBadRequest
	}
	n, err := s.Store.SignOut(ctx, HashToken(token), deviceID, all)
	if err != nil {
		return 0, fmt.Errorf("sign out: %w", err)
	}
	if n > 0 && deviceID == "" {
		s.event(ctx, s.knownVisit(ctx, visit), EventSignedOut, "/account")
	}
	return n, nil
}

// Choice is a change of the batches, the offers or the review requests emails (Phase 6a, 8d): one at a time, with where it was made (account,
// welcome or order, the thank you after buying) and the exact words shown beside the box, kept in the choice record. Nil leaves that choice as it is.
type Choice struct {
	Batches, Offers, Reviews *bool
	Place, Words             string
}

// noWords stands in the choice record for a page opened before choices were recorded, which sends no place or words:
// its tap still saves.
const noWords = "The page did not send the words it showed."

// check refuses two choices at once (the words belong to one box), an unknown place and words that are too long.
func (c *Choice) check() bool {
	set := 0
	for _, b := range []*bool{c.Batches, c.Offers, c.Reviews} {
		if b != nil {
			set++
		}
	}
	if set == 0 {
		return true
	}
	// The database refuses a NUL in text, so one sent by a page would fail the save.
	c.Words = strings.TrimSpace(strings.ReplaceAll(c.Words, "\x00", ""))
	if c.Words == "" {
		c.Words = noWords
	}
	if c.Place == "" {
		c.Place = "account"
	}
	return set == 1 && (c.Place == "account" || c.Place == "welcome" || c.Place == "order") &&
		utf8.RuneCountInString(c.Words) <= 1000
}

// Update changes the name and a message choice. A nil leaves that part as it is.
func (s *Service) Update(ctx context.Context, token string, name *string, choice Choice) (Shopper, error) {
	if !choice.check() {
		return Shopper{}, ErrBadRequest
	}
	if name != nil {
		clean := CleanName(*name)
		if !NameOK(clean) {
			return Shopper{}, ErrBadRequest
		}
		name = &clean
	}
	if !tokenRe.MatchString(token) {
		return Shopper{}, ErrSignedOut
	}
	ok, err := s.Store.Update(ctx, HashToken(token), name, choice)
	if err != nil {
		return Shopper{}, fmt.Errorf("update account: %w", err)
	}
	if !ok {
		return Shopper{}, ErrSignedOut
	}
	return s.Me(ctx, token)
}

// Delete removes the account once the shopper has typed the account's email to confirm. Google cannot prove a
// fresh sign in (it sends no time of the last password), so the typed email is the check.
func (s *Service) Delete(ctx context.Context, token, email, visit string) error {
	if !tokenRe.MatchString(token) {
		return ErrSignedOut
	}
	email = strings.TrimSpace(email)
	if email == "" || len(email) > 254 {
		return ErrWrongEmail
	}
	visit = s.knownVisit(ctx, visit)
	res, err := s.Store.Delete(ctx, HashToken(token), email)
	if err != nil {
		return fmt.Errorf("delete account: %w", err)
	}
	switch res {
	// A person with orders is anonymised instead (orders are kept for GST): for the shopper it is the same.
	case "deleted", "anonymised":
		s.event(ctx, visit, EventDeleted, "/account")
		slog.InfoContext(ctx, "Shopper deleted their account")
		return nil
	case "wrong_email":
		return ErrWrongEmail
	default:
		return ErrSignedOut
	}
}

// NameOK says whether a name is a name: at least one letter, so a dot or a dash never passes the welcome.
func NameOK(name string) bool {
	return strings.IndexFunc(name, unicode.IsLetter) >= 0
}

// CleanName tidies a name: spaces joined, control characters dropped, at most 80 characters. "" when nothing is
// left.
func CleanName(name string) string {
	var b strings.Builder
	space := false
	for _, r := range name {
		switch {
		case unicode.IsSpace(r):
			space = true
		case unicode.IsControl(r) || r == utf8.RuneError || isBidiControl(r):
		default:
			if space && b.Len() > 0 {
				b.WriteByte(' ')
			}
			space = false
			b.WriteRune(r)
		}
	}
	out := b.String()
	if utf8.RuneCountInString(out) > 80 {
		out = strings.TrimSpace(string([]rune(out)[:80]))
	}
	return out
}

// isBidiControl is a character that flips the direction of the text after it, which could make a name read as
// something else on Mission Control's screens.
func isBidiControl(r rune) bool {
	return (r >= 0x202A && r <= 0x202E) || (r >= 0x2066 && r <= 0x2069) || r == 0x200E || r == 0x200F
}
