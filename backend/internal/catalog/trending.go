package catalog

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"slices"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// The trending rail (S6b): the products starred in Mission Control, hung on a rail on the home page.

// RailCutouts say how a piece hangs on the clothing rail (S6g): from a shoulder hanger (clothes), a leather strap
// (anything else) or "photo" when the cut-outs show their own hanger and hook. A nil front hangs the normal photo
// in a leather frame.
type RailCutouts struct {
	Hang  string     `json:"hang"`
	Front *Image     `json:"front"`
	Back  *Image     `json:"back"`
	Side  *Image     `json:"side"`
	Model *RailModel `json:"model"`
}

// RailModel is a piece's real 3D model (one GLB file), shown instead of the cut-outs. Credit names its maker and
// licence, and must be shown with it.
type RailModel struct {
	URL    string `json:"url"`
	Credit string `json:"credit"`
}

// modelKey is the only shape a model key may have; anything else is ignored rather than sent to a browser.
var modelKey = regexp.MustCompile(`^models/[0-9a-f-]{36}/[0-9a-f]{16}\.glb$`)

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

// Trending returns one side's rail, from the cache when it can. The whole store shows his, with every piece on it.
func (s *Service) Trending(ctx context.Context, side Side) (Trending, error) {
	return readcache.Load(ctx, s.cache, side.key(trendingKey), readcache.Fixed[Trending]("trending", readcache.ProductListTag),
		readcache.DefaultTTL, func(ctx context.Context) (Trending, error) { return s.trending(ctx, side) })
}

func (s *Service) trending(ctx context.Context, side Side) (Trending, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rail, err := s.store.GetTrendingRail(ctx, side.rail())
	if err != nil {
		return Trending{}, fmt.Errorf("get trending rail: %w", err)
	}
	out := Trending{Enabled: rail.Enabled != nil && *rail.Enabled, Eyebrow: str(rail.Eyebrow), Heading: str(rail.Heading), Style: railStyle(rail.Style), Items: []TrendingItem{}}
	if !out.Enabled {
		return out, nil
	}
	// Each rail has its own products: the starred ones on the hanging rail, the clothing rail's own list on it. The
	// clothing rail is his alone.
	var ids []pgtype.UUID
	var clothing []dbq.CatalogPublicClothingRailV1
	if out.Style == "clothing" && side != SideWomen {
		if clothing, err = s.store.ListClothingRail(ctx); err != nil {
			return Trending{}, fmt.Errorf("list clothing rail: %w", err)
		}
		for _, r := range clothing {
			ids = append(ids, r.ProductID)
		}
	} else if ids, err = s.store.ListTrendingIDs(ctx, side.rail()); err != nil {
		return Trending{}, fmt.Errorf("list trending: %w", err)
	}
	// A piece whose side was changed after it was starred stays in Mission Control's list and leaves the rail.
	if side != SideAll && len(ids) > 0 {
		made, err := s.audiences(ctx)
		if err != nil {
			return Trending{}, err
		}
		ids = slices.DeleteFunc(ids, func(id pgtype.UUID) bool { return !side.shows(made[id]) })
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
	cutouts := s.railCutouts(clothing, named)
	byID := map[pgtype.UUID]TrendingItem{}
	for _, n := range named {
		vs := variants[n.ID]
		if len(vs) == 0 {
			continue
		}
		price, mrp := startingPrice(vs)
		it := TrendingItem{Card: Card{Slug: str(n.Slug), Name: str(n.Name), PricePaise: price, MRPPaise: mrp, OfferEndsAt: offerEnd(vs), Stock: productStock(vs), SellState: sellState(n.SellState)}, Sizes: []string{}, Rail: cutouts[n.ID]}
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

// railCutouts turns the clothing rail's rows into how each piece hangs, by product.
func (s *Service) railCutouts(rows []dbq.CatalogPublicClothingRailV1, named []dbq.ListCatalogProductsByIDsRow) map[pgtype.UUID]*RailCutouts {
	names := map[pgtype.UUID]string{}
	for _, n := range named {
		names[n.ID] = str(n.Name)
	}
	out := map[pgtype.UUID]*RailCutouts{}
	for _, r := range rows {
		c := &RailCutouts{Hang: "strap"}
		if h := str(r.Hang); h == "hanger" || h == "photo" {
			c.Hang = h
		}
		w, h := int(i32(r.FrontWidth)), int(i32(r.FrontHeight))
		name := names[r.ProductID]
		if len(r.FrontVariants) > 0 {
			c.Front = buildLookImage(s.mediaBase, name, w, h, r.FrontVariants)
		}
		// The back and side share the front's canvas, so they take its size.
		if c.Front != nil && len(r.BackVariants) > 0 {
			c.Back = buildLookImage(s.mediaBase, name+", back", w, h, r.BackVariants)
		}
		if c.Front != nil && len(r.SideVariants) > 0 {
			c.Side = buildLookImage(s.mediaBase, name+", side", w, h, r.SideVariants)
		}
		if k := str(r.ModelKey); modelKey.MatchString(k) && s.mediaBase != "" {
			c.Model = &RailModel{URL: s.mediaBase + "/" + k, Credit: str(r.ModelCredit)}
		}
		out[r.ProductID] = c
	}
	return out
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
		t, err := svc.Trending(r.Context(), ParseSide(r.URL.Query()))
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		slog.DebugContext(r.Context(), "trending rail served", "count", len(t.Items), "enabled", t.Enabled)
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, t)
	})
}
