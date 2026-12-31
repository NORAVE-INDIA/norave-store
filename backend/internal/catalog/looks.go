package catalog

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"slices"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// The lookbook (S6h): photos with products tagged on them, set up in Mission Control. The database view
// catalog_public.looks_v2 holds back looks that are hidden, deleted or without a ready photo, and pieces whose
// product is not live.

// rawPiece is one entry of the view's pieces list.
type rawPiece struct {
	ProductID string  `json:"product_id"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
}

// rawShot is one entry of the view's closer photos.
type rawShot struct {
	ProductID *string         `json:"product_id"`
	FocusX    int32           `json:"focus_x"`
	FocusY    int32           `json:"focus_y"`
	AltText   string          `json:"alt_text"`
	Width     int             `json:"width"`
	Height    int             `json:"height"`
	Variants  json.RawMessage `json:"variants"`
}

// sceneLook is a look that is a whole photo, told in one side's Lookbook. The runway takes a model cut out.
const sceneLook = "scene"

// Looks returns every visible look of one side in Mission Control's order, from the cache when it can. Asked for no
// side it is the runway: the men's cut-outs only.
func (s *Service) Looks(ctx context.Context, side Side) (LooksResponse, error) {
	return readcache.Load(ctx, s.cache, side.key(readcache.LooksKey), readcache.Fixed[LooksResponse](readcache.LooksTag, readcache.ProductListTag),
		readcache.DefaultTTL, func(ctx context.Context) (LooksResponse, error) { return s.looks(ctx, side) })
}

func (s *Service) looks(ctx context.Context, side Side) (LooksResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := s.store.ListLooks(ctx, side.rail())
	if err != nil {
		return LooksResponse{}, fmt.Errorf("list looks: %w", err)
	}
	if side == SideAll {
		rows = slices.DeleteFunc(rows, func(r dbq.CatalogPublicLooksV2) bool { return str(r.Kind) == sceneLook })
	}
	looks, err := s.buildLooks(ctx, rows, side)
	if err != nil {
		return LooksResponse{}, err
	}
	return LooksResponse{Looks: looks}, nil
}

// lookbookOf is the looks a product is tagged in, of either side, for its page. Always a list, never null.
func (s *Service) lookbookOf(ctx context.Context, id pgtype.UUID) ([]Look, error) {
	rows, err := s.store.ListLooksWithProduct(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("list looks of product: %w", err)
	}
	return s.buildLooks(ctx, rows, SideAll)
}

// buildLooks turns view rows into looks. It drops a look whose photo has no usable size, and a piece whose product
// is not live, has nothing to buy or is not for the side asked for; a look left with no piece is dropped too.
func (s *Service) buildLooks(ctx context.Context, rows []dbq.CatalogPublicLooksV2, side Side) ([]Look, error) {
	out := []Look{}
	if len(rows) == 0 {
		return out, nil
	}
	pins, shots := make([][]rawPiece, len(rows)), make([][]rawShot, len(rows))
	var ids []pgtype.UUID
	seen := map[string]bool{}
	want := func(id string) {
		var u pgtype.UUID
		if seen[id] || u.Scan(id) != nil {
			return
		}
		seen[id] = true
		ids = append(ids, u)
	}
	for i, r := range rows {
		if err := json.Unmarshal(r.Pieces, &pins[i]); err != nil {
			slog.WarnContext(ctx, "look pieces unreadable, look skipped", "look", uuidString(r.ID), "error", err)
			pins[i] = nil
			continue
		}
		for _, p := range pins[i] {
			want(p.ProductID)
		}
		if err := json.Unmarshal(r.Shots, &shots[i]); err != nil {
			slog.WarnContext(ctx, "closer photos unreadable, look shown without them", "look", uuidString(r.ID), "error", err)
			shots[i] = nil
		}
		for _, sh := range shots[i] {
			if sh.ProductID != nil {
				want(*sh.ProductID)
			}
		}
	}
	pieces, err := s.pieceCards(ctx, ids, side)
	if err != nil {
		return nil, err
	}
	for i, r := range rows {
		img := buildLookImage(s.mediaBase, str(r.AltText), num(r.Width), num(r.Height), r.Variants)
		if img == nil {
			continue
		}
		look := Look{ID: uuidString(r.ID), Title: str(r.Title), Side: str(r.Side), Kind: str(r.Kind), Line: str(r.Line),
			Image: *img, Focus: focusPoint(r.FocusX, r.FocusY), Pieces: []Piece{}, Shots: []Shot{}}
		for _, p := range pins[i] {
			if card, ok := pieces[p.ProductID]; ok {
				card.X, card.Y = clamp01(p.X), clamp01(p.Y)
				look.Pieces = append(look.Pieces, card)
			}
		}
		for _, sh := range shots[i] {
			photo := buildLookImage(s.mediaBase, sh.AltText, sh.Width, sh.Height, sh.Variants)
			if photo == nil {
				continue
			}
			shot := Shot{Image: *photo, Focus: focusPoint(&sh.FocusX, &sh.FocusY)}
			if sh.ProductID != nil {
				if card, ok := pieces[*sh.ProductID]; ok {
					shot.Piece = &card
				}
			}
			look.Shots = append(look.Shots, shot)
		}
		if len(look.Pieces) > 0 {
			out = append(out, look)
		}
	}
	return out, nil
}

// pieceCards reads the live products named, by id as text, with their starting price and first photo. A product
// with no variants has no price, so it is left out, and so is one the side asked for does not show.
func (s *Service) pieceCards(ctx context.Context, ids []pgtype.UUID, side Side) (map[string]Piece, error) {
	out := map[string]Piece{}
	if len(ids) == 0 {
		return out, nil
	}
	named, err := s.store.ListCatalogProductsByIDs(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("list pieces: %w", err)
	}
	variants, images, err := s.load(ctx, ids)
	if err != nil {
		return nil, err
	}
	var made map[pgtype.UUID]string
	if side != SideAll {
		if made, err = s.audiences(ctx); err != nil {
			return nil, err
		}
	}
	for _, n := range named {
		vs := variants[n.ID]
		if len(vs) == 0 || !side.shows(made[n.ID]) {
			continue
		}
		price, mrp := startingPrice(vs)
		p := Piece{Slug: str(n.Slug), Name: str(n.Name), PricePaise: price, MRPPaise: mrp}
		if imgs := images[n.ID]; len(imgs) > 0 {
			p.Image = &imgs[0]
		}
		out[uuidString(n.ID)] = p
	}
	return out, nil
}

// focusPoint is a photo's focus point as a CSS object-position, the middle when none was set.
func focusPoint(x, y *int32) string {
	if x == nil || y == nil {
		return "50% 50%"
	}
	return fmt.Sprintf("%d%% %d%%", min(max(*x, 0), 100), min(max(*y, 0), 100))
}

// clamp01 keeps a pin on the photo.
func clamp01(v float64) float64 {
	switch {
	case v < 0:
		return 0
	case v > 1:
		return 1
	}
	return v
}

// looksRoutes registers GET /looks.
func looksRoutes(r chi.Router, svc *Service) {
	r.Get("/looks", func(w http.ResponseWriter, r *http.Request) {
		res, err := svc.Looks(r.Context(), ParseSide(r.URL.Query()))
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		slog.DebugContext(r.Context(), "lookbook served", "count", len(res.Looks))
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, res)
	})
}
