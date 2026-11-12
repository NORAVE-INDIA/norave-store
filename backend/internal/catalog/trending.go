package catalog

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// The trending rail (S6b): the products starred in Mission Control, hung on a rail on the home page.

// TrendingItem is one piece on the rail: its card and the sizes on sale.
type TrendingItem struct {
	Card
	Sizes []string `json:"sizes"`
}

// Trending is the rail as the home page shows it. Items is empty while the rail is off.
type Trending struct {
	Enabled bool           `json:"enabled"`
	Eyebrow string         `json:"eyebrow"`
	Heading string         `json:"heading"`
	Items   []TrendingItem `json:"items"`
}

// trendingKey is the cached rail. A star, an order change or a switch clears "trending"; a product change
// (price, photo, stock) clears "products".
const trendingKey = "trending"

// Trending returns the rail, from the cache when it can.
func (s *Service) Trending(ctx context.Context) (Trending, error) {
	return readcache.Load(ctx, s.cache, trendingKey, readcache.Fixed[Trending]("trending", readcache.ProductListTag),
		readcache.DefaultTTL, s.trending)
}

func (s *Service) trending(ctx context.Context) (Trending, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rail, err := s.store.GetTrendingRail(ctx)
	if err != nil {
		return Trending{}, fmt.Errorf("get trending rail: %w", err)
	}
	out := Trending{Enabled: rail.Enabled != nil && *rail.Enabled, Eyebrow: str(rail.Eyebrow), Heading: str(rail.Heading), Items: []TrendingItem{}}
	if !out.Enabled {
		return out, nil
	}
	ids, err := s.store.ListTrendingIDs(ctx)
	if err != nil {
		return Trending{}, fmt.Errorf("list trending: %w", err)
	}
	if len(ids) == 0 {
		return out, nil
	}
	named, err := s.store.ListCatalogProductsByIDs(ctx, ids)
	if err != nil {
		return Trending{}, fmt.Errorf("list trending products: %w", err)
	}
	variants, images, err := s.load(ctx, ids)
	if err != nil {
		return Trending{}, err
	}
	byID := map[pgtype.UUID]TrendingItem{}
	for _, n := range named {
		vs := variants[n.ID]
		if len(vs) == 0 {
			continue
		}
		price, mrp := startingPrice(vs)
		it := TrendingItem{Card: Card{Slug: str(n.Slug), Name: str(n.Name), PricePaise: price, MRPPaise: mrp, Stock: productStock(vs)}, Sizes: []string{}}
		if imgs := images[n.ID]; len(imgs) > 0 {
			it.Image = &imgs[0]
			if len(imgs) > 1 {
				it.HoverImage = &imgs[1]
			}
		}
		for _, v := range vs {
			if v.Size != "" && v.Stock != SoldOut && !containsString(it.Sizes, v.Size) {
				it.Sizes = append(it.Sizes, v.Size)
			}
		}
		byID[n.ID] = it
	}
	for _, id := range ids {
		if it, ok := byID[id]; ok {
			out.Items = append(out.Items, it)
		}
	}
	return out, nil
}

func containsString(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

// trendingRoutes registers GET /trending.
func trendingRoutes(r chi.Router, svc *Service) {
	r.Get("/trending", func(w http.ResponseWriter, r *http.Request) {
		t, err := svc.Trending(r.Context())
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		slog.DebugContext(r.Context(), "trending rail served", "count", len(t.Items), "enabled", t.Enabled)
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, t)
	})
}
