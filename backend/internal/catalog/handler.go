package catalog

import (
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

const (
	defaultLimit = 24
	maxLimit     = 48
	// cacheControl lets a browser or the website keep a page of products for 5 seconds only, so a published price
	// shows quickly. The server side copy is cleared by Mission Control's change notice.
	cacheControl = "public, max-age=5"
)

// Routes registers GET /products, GET /products/{slug} with its batch and cutout, GET /trending, GET /looks, the collection and search pages,
// and a product's reviews.
func Routes(r chi.Router, svc *Service) {
	trendingRoutes(r, svc)
	looksRoutes(r, svc)
	pageRoutes(r, svc)
	batchRoute(r, svc)
	cutoutRoute(r, svc)
	reviewRoutes(r, svc)
	r.Get("/products", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Has("slugs") {
			productsBySlugs(w, r, svc)
			return
		}
		limit := defaultLimit
		if v := r.URL.Query().Get("limit"); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil || n < 1 || n > maxLimit {
				httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "The request is not valid.",
					map[string]string{"limit": "Use a whole number from 1 to 48."})
				return
			}
			limit = n
		}
		res, err := svc.List(r.Context(), limit, r.URL.Query().Get("cursor"))
		switch {
		case errors.Is(err, errBadCursor):
			httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "The request is not valid.",
				map[string]string{"cursor": "This cursor is not valid. Start again from the first page."})
			return
		case err != nil:
			httpapi.Internal(w, r, err)
			return
		}
		slog.DebugContext(r.Context(), "product list served", "count", len(res.Products), "more", res.NextCursor != "")
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, res)
	})

	r.Get("/products/{slug}", func(w http.ResponseWriter, r *http.Request) {
		slug := chi.URLParam(r, "slug")
		if !ValidSlug(slug) {
			notFound(w, r)
			return
		}
		p, err := svc.Get(r.Context(), slug)
		switch {
		case errors.Is(err, ErrNotFound):
			notFound(w, r)
			return
		case err != nil:
			httpapi.Internal(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, ProductResponse{Product: p})
	})
}

// batchReadsPerMinute bounds the live batch read per network: the page reads it every 30 seconds.
const batchReadsPerMinute = 120

// batchRoute is the live batch count of a product, never cached anywhere, so the number a shopper sees is the
// number in the database. A product with no batch answers {"batch": null}.
func batchRoute(r chi.Router, svc *Service) {
	r.With(httpapi.RateLimitNetwork(batchReadsPerMinute)).Get("/products/{slug}/batch", func(w http.ResponseWriter, r *http.Request) {
		slug := chi.URLParam(r, "slug")
		if !ValidSlug(slug) {
			notFound(w, r)
			return
		}
		b, err := svc.Batch(r.Context(), slug)
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		httpapi.JSON(w, http.StatusOK, map[string]any{"batch": b})
	})
}

func notFound(w http.ResponseWriter, r *http.Request) {
	httpapi.Error(w, r, http.StatusNotFound, "PRODUCT_NOT_FOUND", "We could not find that product.", nil)
}

// productsBySlugs answers GET /v1/products?slugs=a,b: the pieces a shopper looked at lately (U3), in that order.
func productsBySlugs(w http.ResponseWriter, r *http.Request, svc *Service) {
	slugs := strings.Split(r.URL.Query().Get("slugs"), ",")
	if len(slugs) > MaxSlugs || slices.ContainsFunc(slugs, func(s string) bool { return !ValidSlug(s) }) {
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "The request is not valid.",
			map[string]string{"slugs": "Send from 1 to 12 product slugs, separated by commas."})
		return
	}
	res, err := svc.BySlugs(r.Context(), slugs)
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	slog.DebugContext(r.Context(), "recently viewed served", "asked", len(slugs), "count", len(res.Products))
	w.Header().Set("Cache-Control", cacheControl)
	httpapi.JSON(w, http.StatusOK, res)
}
