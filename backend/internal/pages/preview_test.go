package pages

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

var (
	keyOne = []byte("0123456789abcdef0123456789abcdef")
	keyTwo = []byte("fedcba9876543210fedcba9876543210")
	clock  = time.Unix(1_800_000_000, 0)
)

// sign mirrors Mission Control's signer, so these tests pin the contract from the store's side.
func sign(keyID string, key []byte, claims map[string]any) string {
	raw, _ := json.Marshal(claims)
	seg := base64.RawURLEncoding.EncodeToString(raw)
	m := hmac.New(sha256.New, key)
	m.Write([]byte("NORAVE-PREVIEW-V1\n" + keyID + "\n" + seg))
	return "v1." + keyID + "." + seg + "." + base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

func claims(v, r int, exp time.Time, back string) map[string]any {
	return map[string]any{"p": "site-preview", "v": v, "r": r, "e": exp.Unix(), "b": back}
}

func goodToken() string {
	return sign("k1", keyOne, claims(3, 7, clock.Add(10*time.Minute), "https://mc.example.com/pages"))
}

type fakeDrafts struct {
	payload    []byte
	err        error
	gotV, gotR int32
	calls      int
}

func (f *fakeDrafts) GetSiteDraft(_ context.Context, a dbq.GetSiteDraftParams) ([]byte, error) {
	f.calls++
	f.gotV, f.gotR = a.Version, a.Revision
	return f.payload, f.err
}

func (f *fakeDrafts) GetPublishedSite(context.Context) (dbq.ContentPublicSiteV1, error) {
	return dbq.ContentPublicSiteV1{Payload: []byte(`{"brand":{"name":"NORAVE","tagline":"Live line"}}`)}, nil
}

const draftPayload = `{"brand":{"name":"NORAVE","tagline":"Draft line"},"mode":{"state":"closed"},"pages":` + doc + `}`

func previewRouter(q DraftReader) http.Handler {
	keys := internalcall.Keys{"k1": keyOne, "k2": keyTwo}
	return httpapi.NewRouter(httpapi.Deps{
		Env: "development", RateLimitPerMin: 100, RequestTimeout: time.Second, Started: time.Now(),
		Mount: func(r chi.Router) { PreviewRoutes(r, keys, q, media, func() time.Time { return clock }) },
	})
}

func previewGet(h http.Handler, auth string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "/v1/preview", nil)
	if auth != "" {
		req.Header.Set("Authorization", auth)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func wantCode(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("status %d, want %d: %s", rec.Code, status, rec.Body)
	}
	if code != "" && !strings.Contains(rec.Body.String(), `"code":"`+code+`"`) {
		t.Fatalf("want code %s, got %s", code, rec.Body)
	}
}

func wantPrivateHeaders(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	for h, want := range map[string]string{
		"Cache-Control":   "private, no-store",
		"X-Robots-Tag":    "noindex, nofollow",
		"Referrer-Policy": "no-referrer",
	} {
		if got := rec.Header().Get(h); got != want {
			t.Errorf("%s = %q, want %q", h, got, want)
		}
	}
}

func TestPreviewServesDraft(t *testing.T) {
	q := &fakeDrafts{payload: []byte(draftPayload)}
	rec := previewGet(previewRouter(q), "Preview "+goodToken())
	wantCode(t, rec, 200, "")
	wantPrivateHeaders(t, rec)
	if q.gotV != 3 || q.gotR != 7 {
		t.Errorf("read draft %d/%d, want 3/7", q.gotV, q.gotR)
	}
	var out struct {
		Site struct {
			Brand   struct{ Tagline string } `json:"brand"`
			Mode    struct{ State string }   `json:"mode"`
			Preview bool                     `json:"preview"`
		} `json:"site"`
		Home  Home   `json:"home"`
		Pages []Page `json:"pages"`
		Back  string `json:"back"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if out.Site.Brand.Tagline != "Draft line" || out.Site.Mode.State != "closed" || !out.Site.Preview {
		t.Errorf("site %+v", out.Site)
	}
	if len(out.Home.Sections) != 1 || len(out.Pages) != 1 || out.Pages[0].Slug != "our-story" {
		t.Errorf("home %+v pages %+v", out.Home, out.Pages)
	}
	if out.Back != "https://mc.example.com/pages" {
		t.Errorf("back %q", out.Back)
	}
}

func TestPreviewServesThePublishedSiteWhenTheLinkNamesNoDraft(t *testing.T) {
	q := &fakeDrafts{payload: []byte(draftPayload)}
	rec := previewGet(previewRouter(q), "Preview "+sign("k1", keyOne, claims(0, 0, clock.Add(time.Minute), "")))
	wantCode(t, rec, 200, "")
	wantPrivateHeaders(t, rec)
	if q.calls != 0 || !strings.Contains(rec.Body.String(), "Live line") || !strings.Contains(rec.Body.String(), `"published":true`) {
		t.Errorf("draft reads %d, body %s", q.calls, rec.Body)
	}
}

func TestPreviewAcceptsEveryListedKey(t *testing.T) {
	q := &fakeDrafts{payload: []byte(draftPayload)}
	tok := sign("k2", keyTwo, claims(1, 1, clock.Add(time.Minute), ""))
	wantCode(t, previewGet(previewRouter(q), "Preview "+tok), 200, "")
}

func TestPreviewDropsBackThatIsNotHTTPS(t *testing.T) {
	for _, back := range []string{"http://mc.example.com/", "javascript:alert(1)", "//evil.example", "/pages", "https://a b"} {
		q := &fakeDrafts{payload: []byte(draftPayload)}
		tok := sign("k1", keyOne, claims(1, 1, clock.Add(time.Minute), back))
		rec := previewGet(previewRouter(q), "Preview "+tok)
		wantCode(t, rec, 200, "")
		if strings.Contains(rec.Body.String(), `"back":"`+back) && back != "" {
			t.Errorf("back %q leaked: %s", back, rec.Body)
		}
	}
}

func TestPreviewRefusals(t *testing.T) {
	good := goodToken()
	parts := strings.Split(good, ".")
	tamperedPayload := parts[0] + "." + parts[1] + "." + base64.RawURLEncoding.EncodeToString([]byte(`{"p":"site-preview","v":3,"r":7,"e":1800000600,"b":""}`)) + "." + parts[3]
	flip := []byte(parts[3])
	if flip[0] == 'A' {
		flip[0] = 'B'
	} else {
		flip[0] = 'A'
	}
	badMAC := strings.Join(parts[:3], ".") + "." + string(flip)
	otherPurpose := sign("k1", keyOne, map[string]any{"p": "other", "v": 3, "r": 7, "e": clock.Add(time.Minute).Unix(), "b": ""})
	tooLong := sign("k1", keyOne, claims(3, 7, clock.Add(16*time.Minute), ""))
	wrongKey := sign("k1", keyTwo, claims(3, 7, clock.Add(time.Minute), ""))
	unknownKeyID := sign("k9", keyOne, claims(3, 7, clock.Add(time.Minute), ""))
	// A key id swapped after signing must fail: the id is inside the signed text.
	swappedID := "v1.k2." + parts[2] + "." + parts[3]

	cases := []struct {
		name, auth string
		status     int
		code       string
	}{
		{"no header", "", 401, "PREVIEW_INVALID"},
		{"wrong scheme", "Bearer " + good, 401, "PREVIEW_INVALID"},
		{"empty token", "Preview ", 401, "PREVIEW_INVALID"},
		{"garbage", "Preview nonsense", 401, "PREVIEW_INVALID"},
		{"too few parts", "Preview v1.k1.abc", 401, "PREVIEW_INVALID"},
		{"too many parts", "Preview " + good + ".x", 401, "PREVIEW_INVALID"},
		{"wrong version tag", "Preview v2." + strings.TrimPrefix(good, "v1."), 401, "PREVIEW_INVALID"},
		{"tampered payload", "Preview " + tamperedPayload, 401, "PREVIEW_INVALID"},
		{"tampered mac", "Preview " + badMAC, 401, "PREVIEW_INVALID"},
		{"padded mac", "Preview " + good + "=", 401, "PREVIEW_INVALID"},
		{"wrong purpose", "Preview " + otherPurpose, 401, "PREVIEW_INVALID"},
		{"signed with another key", "Preview " + wrongKey, 401, "PREVIEW_INVALID"},
		{"unknown key id", "Preview " + unknownKeyID, 401, "PREVIEW_INVALID"},
		{"key id swapped", "Preview " + swappedID, 401, "PREVIEW_INVALID"},
		{"expiry too far away", "Preview " + tooLong, 410, "PREVIEW_EXPIRED"},
		{"expired", "Preview " + sign("k1", keyOne, claims(3, 7, clock.Add(-time.Second), "")), 410, "PREVIEW_EXPIRED"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			q := &fakeDrafts{payload: []byte(draftPayload)}
			rec := previewGet(previewRouter(q), c.auth)
			wantCode(t, rec, c.status, c.code)
			wantPrivateHeaders(t, rec)
			if q.calls != 0 {
				t.Errorf("the draft was read for a refused token")
			}
		})
	}
}

func TestPreviewExpiresAtTheSecond(t *testing.T) {
	q := &fakeDrafts{payload: []byte(draftPayload)}
	atExpiry := sign("k1", keyOne, claims(1, 1, clock, ""))
	wantCode(t, previewGet(previewRouter(q), "Preview "+atExpiry), 200, "")
}

func TestPreviewStaleDraftIs410(t *testing.T) {
	q := &fakeDrafts{err: pgx.ErrNoRows}
	rec := previewGet(previewRouter(q), "Preview "+goodToken())
	wantCode(t, rec, 410, "PREVIEW_EXPIRED")
	wantPrivateHeaders(t, rec)
}

func TestPreviewDatabaseFailureIs500(t *testing.T) {
	q := &fakeDrafts{err: errors.New("boom")}
	rec := previewGet(previewRouter(q), "Preview "+goodToken())
	wantCode(t, rec, 500, "")
	wantPrivateHeaders(t, rec)
}

func TestPreviewBrokenDraftIs500(t *testing.T) {
	q := &fakeDrafts{payload: []byte(`not json`)}
	wantCode(t, previewGet(previewRouter(q), "Preview "+goodToken()), 500, "")
}

func TestPreviewWithoutDatabaseIs503(t *testing.T) {
	wantCode(t, previewGet(previewRouter(nil), "Preview "+goodToken()), 503, "PREVIEW_NOT_SET_UP")
}

func TestPreviewWithoutKeysRefusesEverything(t *testing.T) {
	h := httpapi.NewRouter(httpapi.Deps{
		Env: "development", RateLimitPerMin: 100, RequestTimeout: time.Second, Started: time.Now(),
		Mount: func(r chi.Router) {
			PreviewRoutes(r, internalcall.Keys{}, &fakeDrafts{}, media, func() time.Time { return clock })
		},
	})
	wantCode(t, previewGet(h, "Preview "+goodToken()), 401, "PREVIEW_INVALID")
}

func TestPreviewIsNotReadFromTheQueryString(t *testing.T) {
	q := &fakeDrafts{payload: []byte(draftPayload)}
	req := httptest.NewRequest(http.MethodGet, "/v1/preview?t="+goodToken(), nil)
	rec := httptest.NewRecorder()
	previewRouter(q).ServeHTTP(rec, req)
	wantCode(t, rec, 401, "PREVIEW_INVALID")
}

func TestHTTPSBackRefusesControlCharacters(t *testing.T) {
	for _, in := range []string{"https://mc.example.com/pa\x00ges", "https://mc.example.com/\x7f", "https://mc.example.com/a\tb", "https://mc.example.com/a b", "http://mc.example.com/"} {
		if got := httpsBack(in); got != "" {
			t.Errorf("httpsBack(%q) = %q, want empty", in, got)
		}
	}
	if got := httpsBack("https://mc.example.com/pages/1"); got != "https://mc.example.com/pages/1" {
		t.Errorf("clean address dropped: %q", got)
	}
}
