package site

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

func router(src Source) http.Handler {
	return httpapi.NewRouter(httpapi.Deps{
		Env: "development", RateLimitPerMin: 100, RequestTimeout: time.Second, Started: time.Now(),
		Mount: func(r chi.Router) { Routes(r, src, nil) },
	})
}

func TestDevPreviewParsesAndServes(t *testing.T) {
	src, err := NewDevPreview()
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	router(src).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/site", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	var s Site
	if err := json.Unmarshal(rec.Body.Bytes(), &s); err != nil {
		t.Fatal(err)
	}
	if !s.Preview || s.Brand.Name == "" || len(s.Nav) == 0 || s.Home.Headline == "" {
		t.Fatalf("incomplete preview: %+v", s)
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("preview must not be cached")
	}
}

func TestDevPreviewHasNoOutsideLinksOrDashes(t *testing.T) {
	body := string(devPreviewJSON)
	if strings.Contains(body, "http://") || strings.Contains(body, "https://") {
		t.Error("dev preview must not hardcode outside URLs")
	}
	if strings.Contains(body, "—") || strings.Contains(body, "--") {
		t.Error("no em dashes or double dashes in copy")
	}
}

func TestUnpublishedIs404Envelope(t *testing.T) {
	rec := httptest.NewRecorder()
	router(Unpublished{}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/site", nil))
	if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), `"code":"SITE_NOT_PUBLISHED"`) {
		t.Fatalf("got %d %s", rec.Code, rec.Body.String())
	}
}
