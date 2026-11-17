package account

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

// Keys are the Google sign in keys Mission Control saved (Integrations, Google sign in).
type Keys struct {
	ClientID     string
	ClientSecret string
}

// Claims is what the store takes from Google's signed answer, after every check has passed.
type Claims struct {
	Subject       string
	Email         string
	EmailVerified bool
	Name          string
	// AuthTime is when the shopper last typed their password at Google, when Google says so.
	AuthTime time.Time
}

// Google is the part of Google sign in the service needs, so tests can stand in for it.
type Google interface {
	// AuthURL is the Google address the shopper is sent to. fresh asks Google to check it is really them now.
	AuthURL(ctx context.Context, keys Keys, state, nonce, verifier string, fresh bool) (string, error)
	// Exchange trades the code Google sent back for the shopper's details, checking Google's signature, the
	// issuer, the audience (our client ID), the expiry and the nonce.
	Exchange(ctx context.Context, keys Keys, code, verifier, nonce string) (Claims, error)
}

// ErrGoogle means Google could not be reached or its answer did not pass the checks. It never says which, to
// the shopper; the log does.
var ErrGoogle = errors.New("google sign in failed")

// googleTimeout bounds every call to Google.
const googleTimeout = 10 * time.Second

// OIDC is Google sign in through OpenID Connect: the authorisation code flow with PKCE, a nonce, and the signed
// ID token checked against Google's published keys (fetched once and cached by go-oidc).
type OIDC struct {
	Issuer      string // https://accounts.google.com, or the stand-in Google in development
	RedirectURL string // the store website's /auth/google/callback, from PUBLIC_BASE_URL, never a request header
	HTTP        *http.Client

	mu       sync.Mutex
	provider *oidc.Provider
}

// prov reads Google's discovery document once. A failure is not kept, so the next sign in tries again.
func (g *OIDC) prov(ctx context.Context) (*oidc.Provider, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.provider != nil {
		return g.provider, nil
	}
	ctx, cancel := context.WithTimeout(g.clientCtx(ctx), googleTimeout)
	defer cancel()
	p, err := oidc.NewProvider(ctx, g.Issuer)
	if err != nil {
		return nil, fmt.Errorf("%w: discovery: %w", ErrGoogle, err)
	}
	g.provider = p
	return p, nil
}

func (g *OIDC) clientCtx(ctx context.Context) context.Context {
	c := g.HTTP
	if c == nil {
		c = &http.Client{Timeout: googleTimeout}
	}
	return oidc.ClientContext(ctx, c)
}

func (g *OIDC) config(p *oidc.Provider, keys Keys) *oauth2.Config {
	return &oauth2.Config{
		ClientID:     keys.ClientID,
		ClientSecret: keys.ClientSecret,
		Endpoint:     p.Endpoint(),
		RedirectURL:  g.RedirectURL,
		Scopes:       []string{oidc.ScopeOpenID, "email", "profile"},
	}
}

// AuthURL builds the address on Google's sign in page.
func (g *OIDC) AuthURL(ctx context.Context, keys Keys, state, nonce, verifier string, fresh bool) (string, error) {
	p, err := g.prov(ctx)
	if err != nil {
		return "", err
	}
	opts := []oauth2.AuthCodeOption{oauth2.S256ChallengeOption(verifier), oidc.Nonce(nonce),
		oauth2.SetAuthURLParam("prompt", "select_account")}
	if fresh {
		// max_age=0 asks Google to check it is really them now; the answer's auth_time says when they did.
		opts = append(opts, oauth2.SetAuthURLParam("max_age", "0"))
	}
	return g.config(p, keys).AuthCodeURL(state, opts...), nil
}

type idClaims struct {
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	Name          string `json:"name"`
	AuthTime      int64  `json:"auth_time"`
}

// Exchange trades the code for the shopper's checked details.
func (g *OIDC) Exchange(ctx context.Context, keys Keys, code, verifier, nonce string) (Claims, error) {
	p, err := g.prov(ctx)
	if err != nil {
		return Claims{}, err
	}
	ctx, cancel := context.WithTimeout(g.clientCtx(ctx), googleTimeout)
	defer cancel()
	tok, err := g.config(p, keys).Exchange(ctx, code, oauth2.VerifierOption(verifier))
	if err != nil {
		return Claims{}, fmt.Errorf("%w: code exchange: %w", ErrGoogle, err)
	}
	raw, ok := tok.Extra("id_token").(string)
	if !ok || raw == "" {
		return Claims{}, fmt.Errorf("%w: no ID token in the answer", ErrGoogle)
	}
	idt, err := p.Verifier(&oidc.Config{ClientID: keys.ClientID}).Verify(ctx, raw)
	if err != nil {
		return Claims{}, fmt.Errorf("%w: ID token: %w", ErrGoogle, err)
	}
	if idt.Nonce == "" || idt.Nonce != nonce {
		return Claims{}, fmt.Errorf("%w: nonce does not match", ErrGoogle)
	}
	var c idClaims
	if err := idt.Claims(&c); err != nil {
		return Claims{}, fmt.Errorf("%w: ID token claims: %w", ErrGoogle, err)
	}
	out := Claims{Subject: idt.Subject, Email: c.Email, EmailVerified: c.EmailVerified, Name: c.Name}
	if c.AuthTime > 0 {
		out.AuthTime = time.Unix(c.AuthTime, 0)
	}
	return out, nil
}
