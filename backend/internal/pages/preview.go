package pages

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/site"
)

// The preview token is made by Mission Control (backend/internal/site/preview_token.go there, the reference):
//
//	v1.<keyId>.<base64url(json)>.<base64url(hmac)>
//
// The json is {"p":"site-preview","v":<draft version>,"r":<draft revision, or 0 and 0 for the published site>,"e":<expiry unix seconds>,"b":<back
// address>}. The hmac is HMAC-SHA256, with the key listed under keyId in INTERNAL_HMAC_KEYS, over
// "NORAVE-PREVIEW-V1\n" + keyId + "\n" + the third segment exactly as received.
const (
	previewPurpose = "site-preview"
	previewContext = "NORAVE-PREVIEW-V1"
	previewMaxLife = 15 * 60 // seconds an expiry may lie ahead of now
	previewScheme  = "Preview "
)

type previewClaims struct {
	Purpose  string `json:"p"`
	Version  int32  `json:"v"`
	Revision int32  `json:"r"`
	Expires  int64  `json:"e"`
	Back     string `json:"b"`
}

// Why a token was refused: errInvalidToken answers 401, errExpiredToken 410.
var (
	errInvalidToken = errors.New("preview token is not valid")
	errExpiredToken = errors.New("preview token has expired")
)

// verifyPreview checks the shape, the key id, the signature, the purpose and the expiry, in that order, so a
// forged token is never told apart from a garbled one.
func verifyPreview(token string, keys internalcall.Keys, now time.Time) (previewClaims, error) {
	var c previewClaims
	parts := strings.Split(token, ".")
	if len(parts) != 4 || parts[0] != "v1" || parts[1] == "" || parts[2] == "" || parts[3] == "" {
		return c, errInvalidToken
	}
	got, err := base64.RawURLEncoding.DecodeString(parts[3])
	if err != nil {
		return c, errInvalidToken
	}
	key, ok := keys[parts[1]]
	if !ok {
		return c, errInvalidToken
	}
	m := hmac.New(sha256.New, key)
	m.Write([]byte(previewContext + "\n" + parts[1] + "\n" + parts[2]))
	if !hmac.Equal(got, m.Sum(nil)) {
		return c, errInvalidToken
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil || json.Unmarshal(raw, &c) != nil || c.Purpose != previewPurpose {
		return previewClaims{}, errInvalidToken
	}
	if left := c.Expires - now.Unix(); left < 0 || left > previewMaxLife {
		return previewClaims{}, errExpiredToken
	}
	return c, nil
}

// httpsBack returns s when it is a clean https address, else "". The link is shown to the person who was
// given the token, so only an https address is ever offered.
func httpsBack(s string) string {
	u, err := url.Parse(s)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || strings.ContainsAny(s, " \\") {
		return ""
	}
	for _, r := range s {
		if r < 0x20 || r == 0x7f {
			return ""
		}
	}
	return s
}

// DraftReader is what the preview reads. *dbq.Queries satisfies it. A missing row is pgx.ErrNoRows.
type DraftReader interface {
	GetSiteDraft(ctx context.Context, arg dbq.GetSiteDraftParams) ([]byte, error)
	GetPublishedSite(ctx context.Context) (dbq.ContentPublicSiteV1, error)
}

func (c previewClaims) published() bool { return c.Version == 0 && c.Revision == 0 }

// previewPayload reads the draft a link names, or the published site for a link that names none (a season's look seen
// while no draft waits).
func previewPayload(ctx context.Context, q DraftReader, c previewClaims) ([]byte, error) {
	if c.published() {
		row, err := q.GetPublishedSite(ctx)
		return row.Payload, err
	}
	return q.GetSiteDraft(ctx, dbq.GetSiteDraftParams{Version: c.Version, Revision: c.Revision})
}

// PreviewAnswer is the payload of GET /v1/preview: the draft site, the front page of each side and its pages, plus the
// address to go back to (https only, may be empty).
type PreviewAnswer struct {
	Site  site.Site `json:"site"`
	Home  Home      `json:"home"`
	Women Home      `json:"women"`
	Pages []Page    `json:"pages"`
	Back  string    `json:"back"`
	// Published is true for a link that names no draft: there is nothing to publish from it.
	Published bool `json:"published"`
}

// PreviewRoutes registers GET /preview. It shows the draft to whoever holds a signed link in the Authorization
// header ("Preview <token>"). It never goes through the read cache, and every answer, errors included, says it
// is private, not for search and not to be passed on in a referrer. q may be nil (no database): the answer is 503.
func PreviewRoutes(r chi.Router, keys internalcall.Keys, q DraftReader, mediaBase string, now func() time.Time) {
	r.Get("/preview", func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "private, no-store")
		h.Set("X-Robots-Tag", "noindex, nofollow")
		h.Set("Referrer-Policy", "no-referrer")

		auth := r.Header.Get("Authorization")
		if !strings.HasPrefix(auth, previewScheme) {
			httpapi.Error(w, r, http.StatusUnauthorized, "PREVIEW_INVALID", "This preview link is not valid.", nil)
			return
		}
		claims, err := verifyPreview(strings.TrimPrefix(auth, previewScheme), keys, now())
		switch {
		case errors.Is(err, errExpiredToken):
			httpapi.Error(w, r, http.StatusGone, "PREVIEW_EXPIRED", "This preview has ended.", nil)
			return
		case err != nil:
			httpapi.Error(w, r, http.StatusUnauthorized, "PREVIEW_INVALID", "This preview link is not valid.", nil)
			return
		}
		if q == nil {
			httpapi.Error(w, r, http.StatusServiceUnavailable, "PREVIEW_NOT_SET_UP", "Previews are not set up here.", nil)
			return
		}
		payload, err := previewPayload(r.Context(), q, claims)
		if errors.Is(err, pgx.ErrNoRows) {
			slog.InfoContext(r.Context(), "Preview link points at a draft that has changed", "version", claims.Version, "revision", claims.Revision)
			httpapi.Error(w, r, http.StatusGone, "PREVIEW_EXPIRED", "This preview has ended.", nil)
			return
		}
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		s, err := site.Decode(payload)
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		s.Preview = true
		d := Decode(s.Pages, mediaBase)
		httpapi.JSON(w, http.StatusOK, PreviewAnswer{Site: s, Home: d.Home, Women: d.Women, Pages: d.List, Back: httpsBack(claims.Back), Published: claims.published()})
	})
}
