package catalog

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// The default fake store has no reviews.

func (fakeStore) ProductReviewSummary(context.Context, pgtype.UUID) (dbq.ProductReviewSummaryRow, error) {
	return dbq.ProductReviewSummaryRow{}, nil
}

func (fakeStore) ProductReviews(context.Context, dbq.ProductReviewsParams) ([]dbq.ProductReviewsRow, error) {
	return []dbq.ProductReviewsRow{}, nil
}

func (fakeStore) PublicReviewPhoto(context.Context, dbq.PublicReviewPhotoParams) ([]byte, error) {
	return nil, pgx.ErrNoRows
}

func (fakeStore) PublicReviewAuthorPhoto(context.Context, pgtype.UUID) (dbq.PublicReviewAuthorPhotoRow, error) {
	return dbq.PublicReviewAuthorPhotoRow{}, pgx.ErrNoRows
}

// reviewStore gives Alpha seven shown reviews, one a day from 1 Dec 2026 at 8:00 PM UTC (the next day in IST), the
// newest first, and one photo: photo 1 of review 7.
type reviewStore struct {
	fakeStore
	shown int
}

func (s reviewStore) ProductReviewSummary(_ context.Context, id pgtype.UUID) (dbq.ProductReviewSummaryRow, error) {
	if id != uid(1) {
		return dbq.ProductReviewSummaryRow{}, nil
	}
	return dbq.ProductReviewSummaryRow{Count: int32(s.shown), Average: 4.4286, FitSmall: 1, FitTrue: 5}, nil //nolint:gosec // a test count
}

func (s reviewStore) ProductReviews(_ context.Context, a dbq.ProductReviewsParams) ([]dbq.ProductReviewsRow, error) {
	out := []dbq.ProductReviewsRow{}
	for i := s.shown; i >= 1 && len(out) < int(a.PageSize); i-- {
		at := time.Date(2026, 12, i, 20, 0, 0, 0, time.UTC)
		if a.ProductID != uid(1) || (a.AfterAt.Valid && !at.Before(a.AfterAt.Time)) {
			continue
		}
		out = append(out, dbq.ProductReviewsRow{ID: uid(byte(100 + i)), Stars: 5, Body: "Fits well and the leather is soft.", //nolint:gosec // i is 1..7
			FullName: "Aarav Singh Sandhu", HasPhoto: i == 7, Size: "M", WrittenAt: pgtype.Timestamptz{Time: at, Valid: true}, Photos: int32(min(i/7, 1)), Reply: "Thank you."}) //nolint:gosec // 0 or 1
	}
	return out, nil
}

func (reviewStore) PublicReviewPhoto(_ context.Context, a dbq.PublicReviewPhotoParams) ([]byte, error) {
	if a.ReviewID == uid(107) && a.Position == 1 {
		return []byte("jpeg bytes"), nil
	}
	return nil, pgx.ErrNoRows
}

func reviewsOfPage(t *testing.T, h http.Handler, path string) ReviewsResponse {
	t.Helper()
	rec := getFrom(t, h, path)
	if rec.Code != http.StatusOK {
		t.Fatalf("%s: status %d: %s", path, rec.Code, rec.Body)
	}
	if got := rec.Header().Get("Cache-Control"); got != reviewsCache {
		t.Errorf("Cache-Control = %q, want %q", got, reviewsCache)
	}
	var res ReviewsResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	return res
}

func TestReviewsPages(t *testing.T) {
	h := routerFor(reviewStore{shown: 7}, nil)
	first := reviewsOfPage(t, h, "/v1/products/alpha/reviews")
	if first.Count != 7 || first.Average == nil || *first.Average != 4.4 {
		t.Fatalf("summary = %d, %v; want 7, 4.4", first.Count, first.Average)
	}
	if first.Fit != (FitCounts{Small: 1, True: 5}) {
		t.Errorf("fit = %+v, want 1 small and 5 true to size", first.Fit)
	}
	if len(first.Reviews) != reviewsPage || first.NextCursor == "" {
		t.Fatalf("first page = %d reviews, cursor %q; want 6 and a cursor", len(first.Reviews), first.NextCursor)
	}
	top := first.Reviews[0]
	// Written 7 Dec at 8:00 PM UTC, which is 8 Dec in IST.
	if top.ID != uidText(107) || top.Name != "Aarav S." || !top.Avatar || first.Reviews[1].Avatar || top.WrittenOn != "2026-12-08" || top.Photos != 1 || top.Size != "M" || top.Reply != "Thank you." {
		t.Errorf("newest review = %+v", top)
	}
	second := reviewsOfPage(t, h, "/v1/products/alpha/reviews?cursor="+first.NextCursor)
	if len(second.Reviews) != 1 || second.Reviews[0].ID != uidText(101) || second.NextCursor != "" {
		t.Fatalf("second page = %+v", second)
	}
}

func TestReviewsAverageOnlyFromThree(t *testing.T) {
	for shown, want := range map[int]bool{0: false, 1: false, 2: false, 3: true} {
		res := reviewsOfPage(t, routerFor(reviewStore{shown: shown}, nil), "/v1/products/alpha/reviews")
		if res.Count != shown || (res.Average != nil) != want || len(res.Reviews) != shown {
			t.Errorf("%d shown: count %d, average %v, %d reviews", shown, res.Count, res.Average, len(res.Reviews))
		}
	}
}

func TestReviewsRefused(t *testing.T) {
	h := routerFor(reviewStore{shown: 7}, nil)
	for path, want := range map[string]int{
		"/v1/products/alpha/reviews?cursor=nope":                      http.StatusBadRequest,
		"/v1/products/alpha/reviews?cursor=" + encodeCursor("x", "y"): http.StatusBadRequest,
		"/v1/products/nobody/reviews":                                 http.StatusNotFound,
		"/v1/products/Bad%20Slug/reviews":                             http.StatusNotFound,
	} {
		if rec := getFrom(t, h, path); rec.Code != want {
			t.Errorf("%s: status %d, want %d", path, rec.Code, want)
		}
	}
}

func TestReviewPhoto(t *testing.T) {
	h := routerFor(reviewStore{shown: 7}, nil)
	rec := getFrom(t, h, "/v1/reviews/"+uidText(107)+"/photos/1")
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/jpeg" || rec.Body.String() != "jpeg bytes" {
		t.Fatalf("shown photo: %d %q %q", rec.Code, rec.Header().Get("Content-Type"), rec.Body)
	}
	for _, path := range []string{
		"/v1/reviews/" + uidText(107) + "/photos/2", // not there
		"/v1/reviews/" + uidText(106) + "/photos/1", // not shown
		"/v1/reviews/" + uidText(107) + "/photos/4",
		"/v1/reviews/" + uidText(107) + "/photos/0",
		"/v1/reviews/not-an-id/photos/1",
	} {
		if rec := getFrom(t, h, path); rec.Code != http.StatusNotFound {
			t.Errorf("%s: status %d, want 404", path, rec.Code)
		}
	}
}

func TestShownName(t *testing.T) {
	for full, want := range map[string]string{
		"":                                       "",
		"   ":                                    "",
		"Aarav":                                  "Aarav",
		"Aarav Singh":                            "Aarav S.",
		"  aarav   singh sandhu ":                "aarav S.",
		"Ñandú élan":                             "Ñandú É.",
		"Aarav 2":                                "Aarav",
		"Abcdefghijklmnopqrstuvwxyzabcdefgh Lee": "Abcdefghijklmnopqrstuvwxyzabcd L.",
	} {
		if got := shownName(full); got != want {
			t.Errorf("shownName(%q) = %q, want %q", full, got, want)
		}
	}
}

func TestGooglePhoto(t *testing.T) {
	for raw, want := range map[string]bool{
		"https://lh3.googleusercontent.com/a/abc=s96-c": true,
		"https://googleusercontent.com/a":               true,
		"http://lh3.googleusercontent.com/a":            false,
		"https://lh3.googleusercontent.com.evil.test/a": false,
		"https://evilgoogleusercontent.com/a":           false,
		"https://user@lh3.googleusercontent.com/a":      false,
		"https://lh3.googleusercontent.com:8443/a":      false,
		"":            false,
		"/local/path": false,
	} {
		if got := googlePhoto(raw); got != want {
			t.Errorf("googlePhoto(%q) = %v, want %v", raw, got, want)
		}
	}
}

// photoStore names a Google photo for review 7, a photo elsewhere for review 6, and the writer's own photo for review 4.
type photoStore struct{ reviewStore }

func (photoStore) PublicReviewAuthorPhoto(_ context.Context, id pgtype.UUID) (dbq.PublicReviewAuthorPhotoRow, error) {
	switch id {
	case uid(107):
		return dbq.PublicReviewAuthorPhotoRow{PhotoUrl: "https://lh3.googleusercontent.com/a/aarav=s96-c"}, nil
	case uid(106):
		return dbq.PublicReviewAuthorPhotoRow{PhotoUrl: "https://example.test/me.jpg"}, nil
	case uid(104):
		return dbq.PublicReviewAuthorPhotoRow{Photo: []byte("own photo")}, nil
	}
	return dbq.PublicReviewAuthorPhotoRow{}, pgx.ErrNoRows
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestReviewAvatar(t *testing.T) {
	var asked []string
	google := func(kind string, status int) *http.Client {
		return &http.Client{Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
			asked = append(asked, r.URL.String())
			return &http.Response{StatusCode: status, Header: http.Header{"Content-Type": {kind}}, Body: io.NopCloser(strings.NewReader("face"))}, nil
		})}
	}
	get := func(c *http.Client, id byte) (int, string) {
		svc := NewService(photoStore{reviewStore{shown: 7}}, "https://cdn.test")
		svc.avatars = c
		r := chi.NewRouter()
		reviewRoutes(r, svc)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/reviews/"+uidText(id)+"/avatar", nil))
		return rec.Code, rec.Header().Get("Content-Type") + " " + rec.Body.String()
	}
	if code, body := get(google("image/jpeg", 200), 107); code != http.StatusOK || body != "image/jpeg face" {
		t.Errorf("Google photo: %d %q", code, body)
	}
	if len(asked) != 1 || asked[0] != "https://lh3.googleusercontent.com/a/aarav=s96-c" {
		t.Errorf("asked %v", asked)
	}
	// Their own photo is the store's own, never fetched from anywhere.
	asked = nil
	if code, body := get(google("image/jpeg", 200), 104); code != http.StatusOK || body != "image/jpeg own photo" || len(asked) != 0 {
		t.Errorf("own photo: %d %q, asked %v", code, body, asked)
	}
	for name, c := range map[string]struct {
		client *http.Client
		id     byte
	}{
		"not a Google address": {google("image/jpeg", 200), 106},
		"no review":            {google("image/jpeg", 200), 105},
		"Google refuses":       {google("image/jpeg", 404), 107},
		"not a picture":        {google("text/html", 200), 107},
	} {
		asked = nil
		if code, _ := get(c.client, c.id); code != http.StatusNotFound {
			t.Errorf("%s: status %d, want 404", name, code)
		}
		if c.id == 106 && len(asked) != 0 {
			t.Errorf("%s: asked %v, want no call", name, asked)
		}
	}

	// Kept briefly: a second visitor's request is answered without asking Google again.
	asked = nil
	svc := NewService(photoStore{reviewStore{shown: 7}}, "https://cdn.test")
	svc.avatars = google("image/jpeg", 200)
	svc.WithCache(readcache.New(true, time.Now))
	for range 2 {
		if img, kind, err := svc.ReviewAvatar(context.Background(), uid(107)); err != nil || kind != "image/jpeg" || string(img) != "face" {
			t.Fatalf("cached photo: %q %q %v", img, kind, err)
		}
	}
	if len(asked) != 1 {
		t.Errorf("asked Google %d times, want 1", len(asked))
	}
}
