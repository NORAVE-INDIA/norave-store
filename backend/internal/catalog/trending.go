package catalog

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// The trending rail (S6b): the products starred in Mission Control, hung on a rail on the home page.

// RailCutouts are the see-through pictures a piece hangs with on the clothing rail (S6g), and what it hangs
// from: a shoulder hanger (clothes) or a leather strap (anything else). Back and side are optional.
type RailCutouts struct {
	Hang  string `json:"hang"`
	Front Image  `json:"front"`
	Back  *Image `json:"back"`
	Side  *Image `json:"side"`
}

// TrendingItem is one piece on the rail: its card, the sizes on sale and, on the clothing rail, its cut-outs
// (nil hangs the normal photo in a frame).
type TrendingItem struct {
	Card
	Sizes []string     `json:"sizes"`
	Rail  *RailCutouts `json:"rail"`
}

// Trending is the rail as the home page shows it. Items is empty while the rail is off.
type Trending struct {
	Enabled bool           `json:"enabled"`
	Eyebrow string         `json:"eyebrow"`
	Heading string         `json:"heading"`
	Style   string         `json:"style"` // hanging or clothing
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
	out := Trending{Enabled: rail.Enabled != nil && *rail.Enabled, Eyebrow: str(rail.Eyebrow), Heading: str(rail.Heading), Style: railStyle(rail.Style), Items: []TrendingItem{}}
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
	cutouts := map[pgtype.UUID]*RailCutouts{}
	if out.Style == "clothing" {
		if cutouts, err = s.railCutouts(ctx, ids, named); err != nil {
			return Trending{}, err
		}
	}
	byID := map[pgtype.UUID]TrendingItem{}
	for _, n := range named {
		vs := variants[n.ID]
		if len(vs) == 0 {
			continue
		}
		price, mrp := startingPrice(vs)
		it := TrendingItem{Card: Card{Slug: str(n.Slug), Name: str(n.Name), PricePaise: price, MRPPaise: mrp, Stock: productStock(vs)}, Sizes: []string{}, Rail: cutouts[n.ID]}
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

// railStyle reads the saved style; anything unknown shows the hanging rail.
func railStyle(s *string) string {
	if s != nil && *s == "clothing" {
		return "clothing"
	}
	return "hanging"
}

// railCutouts reads the clothing rail pictures of the pieces on the rail, by product. A piece without a usable
// front picture has no entry.
func (s *Service) railCutouts(ctx context.Context, ids []pgtype.UUID, named []dbq.ListCatalogProductsByIDsRow) (map[pgtype.UUID]*RailCutouts, error) {
	rows, err := s.store.ListRailPictures(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("list rail pictures: %w", err)
	}
	names := map[pgtype.UUID]string{}
	for _, n := range named {
		names[n.ID] = str(n.Name)
	}
	out := map[pgtype.UUID]*RailCutouts{}
	for _, r := range rows {
		w, h := int(i32(r.FrontWidth)), int(i32(r.FrontHeight))
		name := names[r.ProductID]
		front := buildLookImage(s.mediaBase, name, w, h, r.FrontVariants)
		if front == nil {
			continue
		}
		c := &RailCutouts{Hang: "strap", Front: *front}
		if str(r.Hang) == "hanger" {
			c.Hang = "hanger"
		}
		// The back and side share the front's canvas, so they take its size.
		if len(r.BackVariants) > 0 {
			c.Back = buildLookImage(s.mediaBase, name+", back", w, h, r.BackVariants)
		}
		if len(r.SideVariants) > 0 {
			c.Side = buildLookImage(s.mediaBase, name+", side", w, h, r.SideVariants)
		}
		out[r.ProductID] = c
	}
	return out, nil
}

func i32(p *int32) int32 {
	if p == nil {
		return 0
	}
	return *p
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
