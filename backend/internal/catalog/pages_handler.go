package catalog

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// pageRoutes registers GET /collections, GET /collections/{slug}, GET /shop and GET /search.
func pageRoutes(r chi.Router, svc *Service) {
	r.Get("/collections", func(w http.ResponseWriter, r *http.Request) {
		res, err := svc.Collections(r.Context(), ParseSide(r.URL.Query()))
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, res)
	})

	// The shop page: every live piece, with the same filters, sorts and pages as a collection.
	r.Get("/shop", func(w http.ResponseWriter, r *http.Request) {
		q, bad := ParseCollectionQuery(r.URL.Query())
		if len(bad) > 0 {
			badQuery(w, r, bad)
			return
		}
		res, err := svc.Shop(r.Context(), q)
		switch {
		case errors.Is(err, errBadCursor):
			httpapi.Error(w, r, http.StatusBadRequest, "BAD_CURSOR", "The request is not valid.",
				map[string]string{"cursor": "This cursor is not valid. Start again from the first page."})
			return
		case err != nil:
			httpapi.Internal(w, r, err)
			return
		}
		slog.DebugContext(r.Context(), "shop served", "count", len(res.Products), "total", res.Total)
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, res)
	})

	r.Get("/collections/{slug}", func(w http.ResponseWriter, r *http.Request) {
		slug := chi.URLParam(r, "slug")
		if !ValidSlug(slug) {
			collectionNotFound(w, r)
			return
		}
		q, bad := ParseCollectionQuery(r.URL.Query())
		if len(bad) > 0 {
			badQuery(w, r, bad)
			return
		}
		res, err := svc.Collection(r.Context(), slug, q)
		switch {
		case errors.Is(err, ErrCollectionNotFound):
			collectionNotFound(w, r)
			return
		case errors.Is(err, errBadCursor):
			httpapi.Error(w, r, http.StatusBadRequest, "BAD_CURSOR", "The request is not valid.",
				map[string]string{"cursor": "This cursor is not valid. Start again from the first page."})
			return
		case err != nil:
			httpapi.Internal(w, r, err)
			return
		}
		slog.DebugContext(r.Context(), "collection served", "slug", slug, "count", len(res.Products), "total", res.Total)
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, res)
	})

	r.Get("/search", func(w http.ResponseWriter, r *http.Request) {
		bad := map[string]string{}
		q, ok := NormaliseSearch(r.URL.Query().Get("q"))
		if !ok {
			bad["q"] = "Type 2 to 160 characters."
		}
		limit := defaultSearch
		if v := r.URL.Query().Get("limit"); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil || n < 1 || n > maxSearchLimit {
				bad["limit"] = "Use a whole number from 1 to 24."
			} else {
				limit = n
			}
		}
		offers, ok := switchOn(r.URL.Query().Get("offers"))
		if !ok {
			bad["offers"] = "Use 1 or true."
		}
		// ai says the search was sent, not typed: Groq may read a long one, and every one is written down.
		ai, ok := switchOn(r.URL.Query().Get("ai"))
		if !ok {
			bad["ai"] = "Use 1 or true."
		}
		drop := r.URL.Query()["drop"]
		for _, d := range drop {
			if !Droppable[d] || len(drop) > len(Droppable) {
				bad["drop"] = "Use collections, colours, sizes, price, offers, ready, occasion, sort or words."
			}
		}
		if len(bad) > 0 {
			badQuery(w, r, bad)
			return
		}
		var res SearchResponse
		var err error
		side := ParseSide(r.URL.Query())
		if LongSearch(q) {
			res, err = svc.Find(r.Context(), q, side, limit, offers, ai, drop)
			w.Header().Set("Cache-Control", "no-store") // a reading may change with Groq's mood; the store keeps its own
		} else {
			res, err = svc.Search(r.Context(), q, side, limit, offers, ai)
			if ai {
				w.Header().Set("Cache-Control", "no-store") // a sent search is written down each time
			} else {
				w.Header().Set("Cache-Control", cacheControl)
			}
		}
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		httpapi.JSON(w, http.StatusOK, res)
	})
}

func badQuery(w http.ResponseWriter, r *http.Request, fields map[string]string) {
	httpapi.Error(w, r, http.StatusBadRequest, "BAD_QUERY", "The request is not valid.", fields)
}

func collectionNotFound(w http.ResponseWriter, r *http.Request) {
	httpapi.Error(w, r, http.StatusNotFound, "NOT_FOUND", "We could not find that collection.", nil)
}
