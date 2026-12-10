package catalog

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Reviews on the product page (Phase 8, step 8c): what buyers wrote about a piece they kept, once the team showed it.
// Never who wrote it: the page says "Verified buyer".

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
	// Size is the size the buyer kept, "" for a piece without sizes.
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
	out := ReviewsResponse{Count: int(sum.Count), Reviews: make([]Review, 0, min(len(rows), reviewsPage))}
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
			ID: uuidString(r.ID), Stars: int(r.Stars), Body: r.Body, Size: r.Size, Photos: int(r.Photos), Reply: r.Reply,
			WrittenOn: r.WrittenAt.Time.In(storeDay).Format(time.DateOnly),
		})
	}
	return out
}

// ReviewPhoto is photo n (1 to 3) of a review the product page shows with its photos, or errNoPhoto.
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

// reviewRoutes registers GET /products/{slug}/reviews and GET /reviews/{id}/photos/{n}.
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
		if id.Scan(chi.URLParam(r, "id")) != nil || err != nil || n < 1 || n > 3 {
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
}

func noPhoto(w http.ResponseWriter, r *http.Request) {
	httpapi.Error(w, r, http.StatusNotFound, "PHOTO_NOT_FOUND", "We could not find that photo.", nil)
}
