package catalog

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// Reviews on the product page (Phase 8, step 8c): what buyers wrote about a piece they kept, and since 00053 what
// anyone signed in wrote from the piece's page (not marked verified), once the team showed it,
// with who wrote it as their first name and the last name's first letter, and their photo (owner, 10 Dec 2026).

const (
	// reviewsPage is how many reviews the page shows at a time.
	reviewsPage = 6
	// minRated is how many shown reviews a piece needs before its average stars are given (and marked up for search).
	minRated = 3
	// reviewReadsPerMinute bounds the review list reads per network, and reviewPhotosPerMinute the photos: a page of six
	// reviews can show up to 18 of them.
	reviewReadsPerMinute  = 120
	reviewPhotosPerMinute = 360
	// reviewsCache keeps a page of reviews or a photo for a minute: a review the team hides is gone within it.
	reviewsCache = "public, max-age=60"
)

// errNoPhoto means the photo is not one the page shows.
var errNoPhoto = errors.New("review photo not shown")

// Review is one shown review as the product page reads it.
type Review struct {
	ID    string `json:"id"`
	Stars int    `json:"stars"`
	Body  string `json:"body"`
	// Name is who wrote it, "Aarav S.", or "" when their name is not known (the page then says Verified buyer only).
	Name string `json:"name"`
	// Avatar says they have a photo, at /reviews/{id}/avatar.
	Avatar bool `json:"avatar"`
	// Picture is the NORAVÉ picture they chose ("set:hat"), "" for none (onboarding).
	Picture string `json:"picture"`
	// Verified says it was written from an order the writer kept; a review from the piece's page (00053) is not.
	Verified bool `json:"verified"`
	// Size is the size the buyer kept, "" for a piece without sizes or a review that is not a buyer's.
	Size string `json:"size"`
	// WrittenOn is the day it was written in IST, YYYY-MM-DD.
	WrittenOn string `json:"written_on"`
	// Photos is how many photos it shows, 0 to 3, each at /reviews/{id}/photos/{n}.
	Photos int `json:"photos"`
	// Reply is NORAVÉ's answer, "" when there is none.
	Reply string `json:"reply"`
}

// ReviewsResponse is one page of a piece's reviews with its summary.
type ReviewsResponse struct {
	Count int `json:"count"`
	// Average is the stars to one decimal, null below minRated reviews.
	Average    *float64 `json:"average"`
	Reviews    []Review `json:"reviews"`
	NextCursor string   `json:"next_cursor"`
	// Fit is how the shown buyers' reviews say the piece fits (U5); the page words it once enough answered.
	Fit FitCounts `json:"fit"`
}

// FitCounts counts the fit answers of a piece's shown reviews.
type FitCounts struct {
	Small int `json:"small"`
	True  int `json:"true"`
	Large int `json:"large"`
}

// productID is the id of the live product with this slug, from the same cached read as the product page.
func (s *Service) productID(ctx context.Context, slug string) (pgtype.UUID, error) {
	c, err := s.getCached(ctx, slug)
	var id pgtype.UUID
	if err != nil {
		return id, err
	}
	if err := id.Scan(c.id); err != nil {
		return id, fmt.Errorf("product id: %w", err)
	}
	return id, nil
}

// Reviews is one page of the reviews of the product with this slug, after the cursor ("" for the first page), or
// ErrNotFound.
func (s *Service) Reviews(ctx context.Context, slug, cursor string) (ReviewsResponse, error) {
	params := dbq.ProductReviewsParams{PageSize: reviewsPage + 1}
	if cursor != "" {
		at, id, err := decodeCursor(cursor)
		if err != nil {
			return ReviewsResponse{}, err
		}
		t, err := time.Parse(time.RFC3339Nano, at)
		if err != nil || params.AfterID.Scan(id) != nil {
			return ReviewsResponse{}, errBadCursor
		}
		params.AfterAt = pgtype.Timestamptz{Time: t, Valid: true}
	}
	pid, err := s.productID(ctx, slug)
	if err != nil {
		return ReviewsResponse{}, err
	}
	params.ProductID = pid
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	sum, err := s.store.ProductReviewSummary(ctx, pid)
	if err != nil {
		return ReviewsResponse{}, fmt.Errorf("review summary: %w", err)
	}
	rows, err := s.store.ProductReviews(ctx, params)
	if err != nil {
		return ReviewsResponse{}, fmt.Errorf("list reviews: %w", err)
	}
	return reviewsOf(sum, rows), nil
}

// reviewsOf builds the page: the next cursor when there is one more, the average only from minRated reviews.
func reviewsOf(sum dbq.ProductReviewSummaryRow, rows []dbq.ProductReviewsRow) ReviewsResponse {
	out := ReviewsResponse{Count: int(sum.Count), Reviews: make([]Review, 0, min(len(rows), reviewsPage)),
		Fit: FitCounts{Small: int(sum.FitSmall), True: int(sum.FitTrue), Large: int(sum.FitLarge)}}
	if out.Count >= minRated {
		avg := math.Round(sum.Average*10) / 10
		out.Average = &avg
	}
	if len(rows) > reviewsPage {
		rows = rows[:reviewsPage]
		last := rows[len(rows)-1]
		out.NextCursor = encodeCursor(last.WrittenAt.Time.UTC().Format(time.RFC3339Nano), uuidString(last.ID))
	}
	for _, r := range rows {
		out.Reviews = append(out.Reviews, Review{
			ID: uuidString(r.ID), Stars: int(r.Stars), Body: r.Body, Name: shownName(r.FullName), Avatar: r.HasPhoto, Picture: r.Picture,
			Verified: r.Verified, Size: r.Size, Photos: int(r.Photos), Reply: r.Reply,
			WrittenOn: r.WrittenAt.Time.In(storeDay).Format(time.DateOnly),
		})
	}
	return out
}

// shownName is how a review names its writer: the first name and the first letter of the last, "Aarav S.", never the
// whole name. A one word name stays as it is; a long one is cut.
func shownName(full string) string {
	parts := strings.Fields(full)
	if len(parts) == 0 {
		return ""
	}
	first := []rune(parts[0])
	if len(first) > maxFirstName {
		first = first[:maxFirstName]
	}
	name := string(first)
	if len(parts) > 1 {
		for _, c := range parts[len(parts)-1] {
			if unicode.IsLetter(c) {
				name += " " + string(unicode.ToUpper(c)) + "."
				break
			}
		}
	}
	return name
}

// maxFirstName is the most letters of a first name a review shows.
const maxFirstName = 30

// ReviewPhoto is photo n (1 to 5) of a review the product page shows with its photos, or errNoPhoto.
func (s *Service) ReviewPhoto(ctx context.Context, id pgtype.UUID, n int16) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	img, err := s.store.PublicReviewPhoto(ctx, dbq.PublicReviewPhotoParams{ReviewID: id, Position: n})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNoPhoto
	}
	if err != nil {
		return nil, fmt.Errorf("read review photo: %w", err)
	}
	return img, nil
}

// reviewRoutes registers GET /products/{slug}/reviews, GET /reviews/{id}/photos/{n} and GET /reviews/{id}/avatar.
func reviewRoutes(r chi.Router, svc *Service) {
	r.With(httpapi.RateLimitNetwork(reviewReadsPerMinute)).Get("/products/{slug}/reviews", func(w http.ResponseWriter, r *http.Request) {
		slug := chi.URLParam(r, "slug")
		if !ValidSlug(slug) {
			notFound(w, r)
			return
		}
		res, err := svc.Reviews(r.Context(), slug, r.URL.Query().Get("cursor"))
		switch {
		case errors.Is(err, errBadCursor):
			httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "The request is not valid.",
				map[string]string{"cursor": "This cursor is not valid. Start again from the first page."})
			return
		case errors.Is(err, ErrNotFound):
			notFound(w, r)
			return
		case err != nil:
			httpapi.Internal(w, r, err)
			return
		}
		slog.DebugContext(r.Context(), "reviews served", "count", len(res.Reviews), "more", res.NextCursor != "")
		w.Header().Set("Cache-Control", reviewsCache)
		httpapi.JSON(w, http.StatusOK, res)
	})
	r.With(httpapi.RateLimitNetwork(reviewPhotosPerMinute)).Get("/reviews/{id}/photos/{n}", func(w http.ResponseWriter, r *http.Request) {
		var id pgtype.UUID
		n, err := strconv.Atoi(chi.URLParam(r, "n"))
		if id.Scan(chi.URLParam(r, "id")) != nil || err != nil || n < 1 || n > 5 {
			noPhoto(w, r)
			return
		}
		img, err := svc.ReviewPhoto(r.Context(), id, int16(n)) //nolint:gosec // n is 1 to 3, checked above
		switch {
		case errors.Is(err, errNoPhoto):
			noPhoto(w, r)
			return
		case err != nil:
			httpapi.Internal(w, r, err)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Cache-Control", reviewsCache)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		_, _ = w.Write(img)
	})
	r.With(httpapi.RateLimitNetwork(reviewPhotosPerMinute)).Get("/reviews/{id}/avatar", func(w http.ResponseWriter, r *http.Request) {
		var id pgtype.UUID
		if id.Scan(chi.URLParam(r, "id")) != nil {
			noPhoto(w, r)
			return
		}
		img, kind, err := svc.ReviewAvatar(r.Context(), id)
		switch {
		case errors.Is(err, errNoPhoto):
			noPhoto(w, r)
			return
		case err != nil:
			httpapi.Internal(w, r, err)
			return
		}
		w.Header().Set("Content-Type", kind)
		w.Header().Set("Cache-Control", reviewsCache)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		_, _ = w.Write(img)
	})
}

// avatarTimeout and maxAvatar bound the fetch of a writer's photo from Google.
const (
	avatarTimeout = 5 * time.Second
	maxAvatar     = 512 << 10
)

// avatarClient fetches a writer's photo; it never follows a redirect, so the address checked is the one read.
var avatarClient = &http.Client{Timeout: avatarTimeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

// googlePhoto says the address is a Google account photo: https on googleusercontent.com, nothing else in it.
func googlePhoto(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "googleusercontent.com" || strings.HasSuffix(host, ".googleusercontent.com")
}

// ReviewAvatar is the photo of who wrote a review the page shows, fetched from Google so the shopper's browser never
// asks Google, with its type; errNoPhoto when there is none, it is not a Google photo, or Google does not give it.
// It is kept briefly (readcache), so a busy page asks Google once per photo, not once per visitor.
func (s *Service) ReviewAvatar(ctx context.Context, id pgtype.UUID) ([]byte, string, error) {
	a, err := readcache.Load(ctx, s.cache, "review-avatar:"+id.String(), readcache.Fixed[avatar](), readcache.DefaultTTL,
		func(ctx context.Context) (avatar, error) {
			img, kind, err := s.fetchAvatar(ctx, id)
			return avatar{img, kind}, err
		})
	return a.img, a.kind, err
}

// avatar is a writer's photo and its type, as kept.
type avatar struct {
	img  []byte
	kind string
}

func (s *Service) fetchAvatar(ctx context.Context, id pgtype.UUID) ([]byte, string, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	row, err := s.store.PublicReviewAuthorPhoto(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", errNoPhoto
	}
	if err != nil {
		return nil, "", fmt.Errorf("read review writer's photo: %w", err)
	}
	// Their own photo, kept by the store as a JPEG saved again from its pixels (onboarding).
	if len(row.Photo) > 0 {
		return row.Photo, "image/jpeg", nil
	}
	raw := row.PhotoUrl
	if !googlePhoto(raw) {
		return nil, "", errNoPhoto
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return nil, "", errNoPhoto
	}
	res, err := s.avatars.Do(req)
	if err != nil {
		slog.WarnContext(ctx, "A review writer's photo could not be fetched from Google", "error", err)
		return nil, "", errNoPhoto
	}
	defer func() { _ = res.Body.Close() }()
	kind := strings.TrimSpace(strings.Split(res.Header.Get("Content-Type"), ";")[0])
	if res.StatusCode != http.StatusOK || (kind != "image/jpeg" && kind != "image/png" && kind != "image/webp") {
		return nil, "", errNoPhoto
	}
	img, err := io.ReadAll(io.LimitReader(res.Body, maxAvatar+1))
	if err != nil || len(img) == 0 || len(img) > maxAvatar {
		return nil, "", errNoPhoto
	}
	return img, kind, nil
}

func noPhoto(w http.ResponseWriter, r *http.Request) {
	httpapi.Error(w, r, http.StatusNotFound, "PHOTO_NOT_FOUND", "We could not find that photo.", nil)
}
