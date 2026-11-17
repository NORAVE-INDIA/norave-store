package catalog

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// The lookbook (S6h): photos with products tagged on them, set up in Mission Control. The database view
// catalog_public.looks_v1 holds back looks that are hidden, deleted or without a ready photo, and pieces whose
// product is not live.

// rawPiece is one entry of the view's pieces list.
type rawPiece struct {
	ProductID string  `json:"product_id"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
}

// Looks returns every visible look in runway order, from the cache when it can.
func (s *Service) Looks(ctx context.Context) (LooksResponse, error) {
	return readcache.Load(ctx, s.cache, readcache.LooksKey, readcache.Fixed[LooksResponse](readcache.LooksTag, readcache.ProductListTag),
		readcache.DefaultTTL, s.looks)
}

func (s *Service) looks(ctx context.Context) (LooksResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := s.store.ListLooks(ctx)
	if err != nil {
		return LooksResponse{}, fmt.Errorf("list looks: %w", err)
	}
	looks, err := s.buildLooks(ctx, rows)
	if err != nil {
		return LooksResponse{}, err
	}
	return LooksResponse{Looks: looks}, nil
}

// lookbookOf is the looks a product is tagged in, for its page. Always a list, never null.
func (s *Service) lookbookOf(ctx context.Context, id pgtype.UUID) ([]Look, error) {
	rows, err := s.store.ListLooksWithProduct(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("list looks of product: %w", err)
	}
	return s.buildLooks(ctx, rows)
}

// buildLooks turns view rows into looks. It drops a look whose photo has no usable size, and a piece whose product
// is not live or has nothing to buy; a look left with no piece is dropped too.
func (s *Service) buildLooks(ctx context.Context, rows []dbq.CatalogPublicLooksV1) ([]Look, error) {
	out := []Look{}
	if len(rows) == 0 {
		return out, nil
	}
	pins := make([][]rawPiece, len(rows))
	var ids []pgtype.UUID
	seen := map[string]bool{}
	for i, r := range rows {
		if err := json.Unmarshal(r.Pieces, &pins[i]); err != nil {
			slog.WarnContext(ctx, "look pieces unreadable, look skipped", "look", uuidString(r.ID), "error", err)
			pins[i] = nil
			continue
		}
		for _, p := range pins[i] {
			var u pgtype.UUID
			if seen[p.ProductID] || u.Scan(p.ProductID) != nil {
				continue
			}
			seen[p.ProductID] = true
			ids = append(ids, u)
		}
	}
	pieces, err := s.pieceCards(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i, r := range rows {
		img := buildLookImage(s.mediaBase, str(r.AltText), num(r.Width), num(r.Height), r.Variants)
		if img == nil {
			continue
		}
		look := Look{ID: uuidString(r.ID), Title: str(r.Title), Image: *img, Pieces: []Piece{}}
		for _, p := range pins[i] {
			if card, ok := pieces[p.ProductID]; ok {
				card.X, card.Y = clamp01(p.X), clamp01(p.Y)
				look.Pieces = append(look.Pieces, card)
			}
		}
		if len(look.Pieces) > 0 {
			out = append(out, look)
		}
	}
	return out, nil
}

// pieceCards reads the live products named, by id as text, with their starting price and first photo. A product
// with no variants has no price, so it is left out.
func (s *Service) pieceCards(ctx context.Context, ids []pgtype.UUID) (map[string]Piece, error) {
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
	for _, n := range named {
		vs := variants[n.ID]
		if len(vs) == 0 {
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
		res, err := svc.Looks(r.Context())
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		slog.DebugContext(r.Context(), "lookbook served", "count", len(res.Looks))
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, res)
	})
}
