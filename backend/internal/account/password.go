package account

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

// Password rules: at least 10 characters (a long phrase is easier to remember than symbols), at most 128, and not one
// of the passwords everyone tries first.
const (
	passwordMin = 10
	passwordMax = 128
	// After this many password tries for one email in 15 minutes, only a code signs in.
	passwordTries = 10
)

// argon2id settings: OWASP's lowest recommended (19 MiB, 2 passes, 1 lane), which keeps a sign in under a tenth of a
// second on a small server.
const (
	argonTime    = 2
	argonMemory  = 19 * 1024
	argonThreads = 1
	argonKeyLen  = 32
	argonSaltLen = 16
)

// argonGate lets at most 4 password hashes run at once (about 76 MiB at most on a 256 MiB server). Without it, a
// burst of guesses from two networks needs more memory than the server has and it restarts. Others wait up to
// argonWait for a place, then get ErrBusy, so a flood can never hold real shoppers in a queue forever.
var argonGate = make(chan struct{}, 4)

var argonWait = 3 * time.Second

// ErrBusy means every place for a password check stayed taken for argonWait.
var ErrBusy = errors.New("too many password checks at once")

// idKey is argon2.IDKey behind the gate.
func idKey(password, salt []byte, tim, mem uint32, threads uint8, keyLen uint32) ([]byte, error) {
	select {
	case argonGate <- struct{}{}:
	case <-time.After(argonWait):
		return nil, ErrBusy
	}
	defer func() { <-argonGate }()
	return argon2.IDKey(password, salt, tim, mem, threads, keyLen), nil
}

// commonPasswords are refused whatever their length.
var commonPasswords = map[string]bool{
	"1234567890": true, "0123456789": true, "1111111111": true, "0000000000": true, "12345678910": true,
	"123456789a": true, "qwertyuiop": true, "asdfghjkl1": true, "password12": true, "password123": true,
	"password1234": true, "passw0rd123": true, "iloveyou12": true, "india12345": true, "welcome123": true,
	"abcdefghij": true, "abcd123456": true, "norave1234": true, "norave12345": true, "noraveindia": true,
	"cowboy1234": true, "letmein123": true, "qwerty12345": true, "1q2w3e4r5t": true, "zaq12wsxcde": true,
}

// HashPassword is the argon2id hash in its usual encoded form, with a fresh random salt.
func HashPassword(password string) (string, error) {
	salt := make([]byte, argonSaltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("password salt: %w", err)
	}
	key, err := idKey([]byte(password), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s", argon2.Version, argonMemory, argonTime, argonThreads,
		base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(key)), nil
}

// errBadHash means a stored hash could not be read.
var errBadHash = errors.New("stored password hash is not readable")

// CheckPassword says whether the password matches the encoded hash, in constant time.
func CheckPassword(password, encoded string) (bool, error) {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return false, errBadHash
	}
	var version int
	if _, err := fmt.Sscanf(parts[2], "v=%d", &version); err != nil || version != argon2.Version {
		return false, errBadHash
	}
	var mem, tim uint32
	var threads uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &mem, &tim, &threads); err != nil {
		return false, errBadHash
	}
	// Our hashes use 19 MiB. Over 64 MiB is refused, so the 4 places of the gate never need more than the server has.
	if mem == 0 || mem > 64*1024 || tim == 0 || tim > 10 || threads == 0 {
		return false, errBadHash
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		return false, errBadHash
	}
	want, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil || len(want) == 0 || len(want) > 64 {
		return false, errBadHash
	}
	got, err := idKey([]byte(password), salt, tim, mem, threads, uint32(len(want))) // #nosec G115 -- len(want) <= 64
	if err != nil {
		return false, err
	}
	return subtle.ConstantTimeCompare(got, want) == 1, nil
}

// dummyHash is checked when an email has no password, so the answer takes as long as a real check.
var dummyHash = func() string {
	h, err := HashPassword("norave-no-such-password")
	if err != nil {
		panic(err)
	}
	return h
}()

// CheckNewPassword says whether a password may be set, in the shopper's words.
func CheckNewPassword(password, email string) error {
	// Spaces at the ends do not count towards the length; spaces inside a phrase do.
	n := utf8.RuneCountInString(strings.TrimSpace(password))
	if n < passwordMin || utf8.RuneCountInString(password) > passwordMax {
		return ErrWeakPass
	}
	low := strings.ToLower(password)
	if commonPasswords[low] {
		return ErrWeakPass
	}
	if local, _, ok := strings.Cut(strings.ToLower(email), "@"); ok && local != "" && (low == local || low == strings.ToLower(email)) {
		return ErrWeakPass
	}
	if strings.Count(low, string([]rune(low)[0])) == utf8.RuneCountInString(low) {
		return ErrWeakPass
	}
	return nil
}

// PasswordIn is a password sign in as the website sends it.
type PasswordIn struct {
	Email, Password string
	Network         string // the shopper's network, kept only as a one way tag
	OldToken        string
	UserAgent       string
	Visit           string
}

// PasswordSignIn signs in with an email and a password. A wrong password and an email with no password (or no
// account) answer alike and take the same time. Every try is counted before the check, so past 10 tries in 15
// minutes for one email only a code works, however many guesses arrive at once.
func (s *Service) PasswordSignIn(ctx context.Context, in PasswordIn) (Finished, error) {
	email, err := CleanEmail(in.Email)
	if err != nil || len(in.Password) == 0 || len(in.Password) > 4*passwordMax {
		return Finished{}, ErrBadLogin
	}
	look, err := s.Store.PasswordTry(ctx, email, NetworkTag(in.Network))
	if err != nil {
		return Finished{}, fmt.Errorf("look up password: %w", err)
	}
	if look.RecentTries >= passwordTries {
		return Finished{}, ErrTooMany
	}
	stored := look.Hash
	if stored == "" {
		stored = dummyHash
	}
	ok, err := CheckPassword(in.Password, stored)
	if errors.Is(err, ErrBusy) {
		return Finished{}, ErrBusy
	}
	if err != nil {
		slog.ErrorContext(ctx, "A stored password hash could not be read", "err", err)
		ok = false
	}
	if !ok || look.Hash == "" {
		return Finished{}, ErrBadLogin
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
	result, err := s.Store.SignInPassword(ctx, PasswordSignInRow{Email: email, Hash: look.Hash, TokenHash: HashToken(token),
		OldHash: old, Device: DeviceName(in.UserAgent), Visit: visit})
	if err != nil {
		return Finished{}, fmt.Errorf("sign in with password: %w", err)
	}
	switch result {
	case "ok":
	case "blocked":
		return Finished{}, ErrBlocked
	default: // changed in between
		return Finished{}, ErrBadLogin
	}
	s.event(ctx, visit, EventSignedInPassword, "/sign-in")
	slog.InfoContext(ctx, "Shopper signed in with a password")
	return Finished{Token: token, Next: "/"}, nil
}

// SetPassword sets or changes the signed in shopper's password. The inbox must have been proved on this browser in
// the last 15 minutes (a code or Google); otherwise ErrNotFresh, and the page sends a code first. Every other device
// is signed out.
func (s *Service) SetPassword(ctx context.Context, token, password, visit string) error {
	me, err := s.Me(ctx, token)
	if err != nil {
		return err
	}
	if err := CheckNewPassword(password, me.Email); err != nil {
		return err
	}
	hash, err := HashPassword(password)
	if err != nil {
		return err
	}
	result, err := s.Store.SetPassword(ctx, HashToken(token), hash)
	if err != nil {
		return fmt.Errorf("set password: %w", err)
	}
	switch result {
	case "set":
	case "not_fresh":
		return ErrNotFresh
	default:
		return ErrSignedOut
	}
	s.event(ctx, s.knownVisit(ctx, visit), EventPasswordSet, "/account")
	slog.InfoContext(ctx, "Shopper set a password")
	return nil
}
