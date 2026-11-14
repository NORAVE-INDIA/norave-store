package pages

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/site"
)

type fakeSource struct {
	s     site.Site
	err   error
	calls int
}

func (f *fakeSource) Site(context.Context) (site.Site, error) {
	f.calls++
	return f.s, f.err
}

func router(src site.Source, cache *readcache.Cache) http.Handler {
	return httpapi.NewRouter(httpapi.Deps{
		Env: "development", RateLimitPerMin: 100, RequestTimeout: time.Second, Started: time.Now(),
		Mount: func(r chi.Router) { Routes(r, src, cache, media) },
	})
}

func get(h http.Handler, path string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

const doc = `{"home":{"sections":[{"id":"s_1","type":"hero","headline":"Ride"},{"id":"s_2","type":"band","hidden":true}]},
"list":[{"id":"p_1","slug":"our-story","title":"Our story","seo":{"title":"Story","description":"About us"},"sections":[{"id":"s_3","type":"text","body":"Words"}]},
{"id":"p_2","slug":"secret","title":"Secret","hidden":true}]}`

func TestHome(t *testing.T) {
	rec := get(router(&fakeSource{s: site.Site{Pages: json.RawMessage(doc)}}, nil), "/v1/home")
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var out struct {
		Sections []Section `json:"sections"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || len(out.Sections) != 1 || out.Sections[0].Headline != "Ride" {
		t.Fatalf("got %s (%v)", rec.Body, err)
	}
	if rec.Header().Get("Cache-Control") != site.PublishedCacheControl {
		t.Errorf("cache control %q", rec.Header().Get("Cache-Control"))
	}
}

func TestListLeavesOutHiddenAndSections(t *testing.T) {
	rec := get(router(&fakeSource{s: site.Site{Pages: json.RawMessage(doc)}}, nil), "/v1/pages")
	if rec.Code != 200 {
		t.Fatalf("status %d", rec.Code)
	}
	body := rec.Body.String()
	if !strings.Contains(body, `"slug":"our-story"`) || strings.Contains(body, "secret") || strings.Contains(body, "sections") {
		t.Fatalf("got %s", body)
	}
}

func TestPageBySlug(t *testing.T) {
	h := router(&fakeSource{s: site.Site{Pages: json.RawMessage(doc)}}, nil)
	rec := get(h, "/v1/pages/our-story")
	var p Page
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &p) != nil || p.Title != "Our story" || len(p.Sections) != 1 {
		t.Fatalf("got %d %s", rec.Code, rec.Body)
	}
	for _, slug := range []string{"secret", "nope", "Our-Story"} {
		rec := get(h, "/v1/pages/"+slug)
		if rec.Code != 404 || !strings.Contains(rec.Body.String(), `"code":"PAGE_NOT_FOUND"`) {
			t.Errorf("%s: got %d %s", slug, rec.Code, rec.Body)
		}
	}
}

func TestSiteWithoutPagesAnswersEmpty(t *testing.T) {
	h := router(&fakeSource{s: site.Site{}}, nil)
	rec := get(h, "/v1/home")
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"sections":[]`) {
		t.Fatalf("home: %d %s", rec.Code, rec.Body)
	}
	rec = get(h, "/v1/pages")
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"pages":[]`) {
		t.Fatalf("list: %d %s", rec.Code, rec.Body)
	}
	if get(h, "/v1/pages/x").Code != 404 {
		t.Error("unknown page must be 404")
	}
}

func TestNotPublishedAndErrors(t *testing.T) {
	rec := get(router(&fakeSource{err: site.ErrNotPublished}, nil), "/v1/home")
	if rec.Code != 404 || !strings.Contains(rec.Body.String(), `"code":"SITE_NOT_PUBLISHED"`) {
		t.Fatalf("got %d %s", rec.Code, rec.Body)
	}
	rec = get(router(&fakeSource{err: errors.New("boom")}, nil), "/v1/pages")
	if rec.Code != 500 {
		t.Fatalf("got %d", rec.Code)
	}
}

func TestPreviewSiteIsNotCached(t *testing.T) {
	rec := get(router(&fakeSource{s: site.Site{Preview: true}}, nil), "/v1/home")
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("cache control %q", rec.Header().Get("Cache-Control"))
	}
}

func TestSharesSiteCacheEntry(t *testing.T) {
	src := &fakeSource{s: site.Site{Pages: json.RawMessage(doc)}}
	cache := readcache.New(true, time.Now)
	h := router(src, cache)
	get(h, "/v1/home")
	get(h, "/v1/pages")
	get(h, "/v1/pages/our-story")
	if src.calls != 1 {
		t.Fatalf("source read %d times, want 1 (one cached site)", src.calls)
	}
	cache.PurgeTags([]string{readcache.SiteTag})
	get(h, "/v1/home")
	if src.calls != 2 {
		t.Fatalf("a site change must clear pages too, calls = %d", src.calls)
	}
}
