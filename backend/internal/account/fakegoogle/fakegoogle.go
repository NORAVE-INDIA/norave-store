// Package fakegoogle is a stand-in for Google's sign in, for the account tests and the local browser walk
// (cmd/devgoogle). It speaks the same OpenID Connect as Google: discovery, the sign in page, the token exchange
// with PKCE, signed ID tokens and the key set. It is never part of the store's API: only tests and cmd/devgoogle
// import it, and cmd/devgoogle refuses to start outside development.
package fakegoogle

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"html/template"
	"net/http"
	"net/url"
	"sync"
	"time"

	"github.com/go-jose/go-jose/v4"
)

// Person is who signs in at the stand-in.
type Person struct {
	Subject, Email, Name string
	Picture              string // the profile photo address; left out of the token when empty
	Unverified           bool   // email_verified false
}

// Tamper makes the next ID tokens wrong in one way, for the refusal tests.
type Tamper struct {
	Audience string // a different client ID
	Issuer   string // a different issuer
	Nonce    string // a different nonce
	Expired  bool
}

type grant struct {
	person    Person
	clientID  string
	redirect  string
	nonce     string
	challenge string
	authTime  time.Time
}

// Server is the stand-in Google. Auto set means the sign in page answers at once as that person (tests); left nil
// it shows a small form to pick a person (the local walk).
type Server struct {
	Issuer       string // the address this server answers on, set before use
	ClientID     string
	ClientSecret string
	Auto         *Person
	Tamper       Tamper
	Now          func() time.Time

	once  sync.Once
	key   *rsa.PrivateKey
	mu    sync.Mutex
	codes map[string]grant
}

func (s *Server) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Server) init() {
	s.once.Do(func() {
		k, err := rsa.GenerateKey(rand.Reader, 2048)
		if err != nil {
			panic(err)
		}
		s.key = k
		s.codes = map[string]grant{}
	})
}

// ServeHTTP answers Google's addresses.
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.init()
	switch r.URL.Path {
	case "/.well-known/openid-configuration":
		writeJSON(w, map[string]any{
			"issuer":                                s.Issuer,
			"authorization_endpoint":                s.Issuer + "/o/oauth2/v2/auth",
			"token_endpoint":                        s.Issuer + "/token",
			"jwks_uri":                              s.Issuer + "/certs",
			"response_types_supported":              []string{"code"},
			"subject_types_supported":               []string{"public"},
			"id_token_signing_alg_values_supported": []string{"RS256"},
		})
	case "/certs":
		writeJSON(w, jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &s.key.PublicKey, KeyID: "fake-1", Algorithm: "RS256", Use: "sig"}}})
	case "/o/oauth2/v2/auth":
		s.authorize(w, r)
	case "/token":
		s.token(w, r)
	default:
		http.NotFound(w, r)
	}
}

var page = template.Must(template.New("p").Parse(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Stand-in Google</title><body style="font-family:sans-serif;max-width:28rem;margin:3rem auto;padding:0 1rem">
<h1>Stand-in Google</h1><p>This page only runs on this computer, for testing sign in. Nobody's real Google account is used.</p>
<form method="post"><input type="hidden" name="q" value="{{.Q}}">
<p><label>Name<br><input name="name" value="Test Shopper" maxlength="200" style="width:100%"></label></p>
<p><label>Email<br><input name="email" value="test-shopper@example.com" style="width:100%"></label></p>
<p><label>Google account number<br><input name="sub" value="test-sub-1" style="width:100%"></label></p>
<p><label><input type="checkbox" name="unverified"> Google has not confirmed this email</label></p>
<p><button name="go" value="ok">Continue</button> <button name="go" value="cancel">Cancel</button></p></form>`))

func (s *Server) authorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	if r.Method == http.MethodPost {
		if err := r.ParseForm(); err != nil {
			http.Error(w, "bad form", http.StatusBadRequest)
			return
		}
		orig, err := url.ParseQuery(r.PostForm.Get("q"))
		if err != nil {
			http.Error(w, "bad form", http.StatusBadRequest)
			return
		}
		q = orig
	}
	redirect, state := q.Get("redirect_uri"), q.Get("state")
	if q.Get("client_id") != s.ClientID || q.Get("response_type") != "code" || q.Get("code_challenge_method") != "S256" || redirect == "" {
		http.Error(w, "bad sign in request", http.StatusBadRequest)
		return
	}
	var who Person
	switch {
	case s.Auto != nil:
		who = *s.Auto
	case r.Method == http.MethodPost && r.PostForm.Get("go") == "cancel":
		back(w, r, redirect, url.Values{"error": {"access_denied"}, "state": {state}})
		return
	case r.Method == http.MethodPost:
		who = Person{Subject: r.PostForm.Get("sub"), Email: r.PostForm.Get("email"), Name: r.PostForm.Get("name"),
			Unverified: r.PostForm.Get("unverified") != ""}
	default:
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_ = page.Execute(w, map[string]string{"Q": q.Encode()})
		return
	}
	code := random()
	s.mu.Lock()
	s.codes[code] = grant{person: who, clientID: s.ClientID, redirect: redirect, nonce: q.Get("nonce"),
		challenge: q.Get("code_challenge"), authTime: s.now()}
	s.mu.Unlock()
	back(w, r, redirect, url.Values{"code": {code}, "state": {state}})
}

// back sends the browser to the store's callback. Like Google, which only sends to addresses registered for the
// app, the stand-in only sends to this computer.
func back(w http.ResponseWriter, r *http.Request, redirect string, v url.Values) {
	u, err := url.Parse(redirect)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || (u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1") {
		http.Error(w, "bad redirect", http.StatusBadRequest)
		return
	}
	u.RawQuery = v.Encode()
	http.Redirect(w, r, u.String(), http.StatusFound) //nolint:gosec // only this computer's addresses pass the check above
}

func (s *Server) token(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		tokenError(w, "invalid_request")
		return
	}
	id, secret, ok := r.BasicAuth()
	if !ok {
		id, secret = r.PostForm.Get("client_id"), r.PostForm.Get("client_secret")
	}
	if subtle.ConstantTimeCompare([]byte(id), []byte(s.ClientID)) != 1 || subtle.ConstantTimeCompare([]byte(secret), []byte(s.ClientSecret)) != 1 {
		w.WriteHeader(http.StatusUnauthorized)
		tokenError(w, "invalid_client")
		return
	}
	code := r.PostForm.Get("code")
	s.mu.Lock()
	g, found := s.codes[code]
	delete(s.codes, code)
	s.mu.Unlock()
	sum := sha256.Sum256([]byte(r.PostForm.Get("code_verifier")))
	if !found || r.PostForm.Get("redirect_uri") != g.redirect || base64.RawURLEncoding.EncodeToString(sum[:]) != g.challenge {
		w.WriteHeader(http.StatusBadRequest)
		tokenError(w, "invalid_grant")
		return
	}
	now := s.now()
	claims := map[string]any{
		"iss": s.Issuer, "aud": g.clientID, "sub": g.person.Subject, "email": g.person.Email,
		"email_verified": !g.person.Unverified, "name": g.person.Name, "nonce": g.nonce,
		"iat": now.Unix(), "exp": now.Add(time.Hour).Unix(), "auth_time": g.authTime.Unix(),
	}
	if g.person.Picture != "" {
		claims["picture"] = g.person.Picture
	}
	if s.Tamper.Audience != "" {
		claims["aud"] = s.Tamper.Audience
	}
	if s.Tamper.Issuer != "" {
		claims["iss"] = s.Tamper.Issuer
	}
	if s.Tamper.Nonce != "" {
		claims["nonce"] = s.Tamper.Nonce
	}
	if s.Tamper.Expired {
		claims["iat"], claims["exp"] = now.Add(-2*time.Hour).Unix(), now.Add(-time.Hour).Unix()
	}
	raw, err := s.sign(claims)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		tokenError(w, "server_error")
		return
	}
	writeJSON(w, map[string]any{"access_token": random(), "token_type": "Bearer", "expires_in": 3600, "id_token": raw})
}

func (s *Server) sign(claims map[string]any) (string, error) {
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: jose.JSONWebKey{Key: s.key, KeyID: "fake-1"}},
		(&jose.SignerOptions{}).WithType("JWT"))
	if err != nil {
		return "", err
	}
	body, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	obj, err := signer.Sign(body)
	if err != nil {
		return "", err
	}
	return obj.CompactSerialize()
}

func random() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func tokenError(w http.ResponseWriter, code string) {
	writeJSON(w, map[string]string{"error": code})
}
