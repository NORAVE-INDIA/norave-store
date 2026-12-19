package catalog

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgtype"
)

// Cards reads live products by id as the store's cards (photo, starting price, stock, how it is sold), keyed by id.
// A product that is not live or has no sizes yet is left out. Saved pieces use it (Phase 4, step 4c).
func (s *Service) Cards(ctx context.Context, ids []pgtype.UUID) (map[pgtype.UUID]Card, error) {
	out := map[pgtype.UUID]Card{}
	if len(ids) == 0 {
		return out, nil
	}
	named, err := s.store.ListCatalogProductsByIDs(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("list cards: %w", err)
	}
	variants, images, err := s.load(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, n := range named {
		if vs := variants[n.ID]; len(vs) > 0 {
			out[n.ID] = buildCard(str(n.Slug), str(n.Name), n.SellState, vs, images[n.ID])
		}
	}
	return out, nil
}

// pairsOf is the pieces to wear with a product (U4) as cards, in the order the team chose; a pick with nothing to buy
// is left out. Always a list, never null.
func (s *Service) pairsOf(ctx context.Context, id pgtype.UUID) ([]Card, error) {
	ids, err := s.store.ListProductPairs(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("list the pieces to wear with it: %w", err)
	}
	cards, err := s.Cards(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make([]Card, 0, len(ids))
	for _, pid := range ids {
		if c, ok := cards[pid]; ok {
			out = append(out, c)
		}
	}
	return out, nil
}

// MaxSlugs is the most pieces one Recently viewed read asks for (U3).
const MaxSlugs = 12

// BySlugs reads live products by slug as cards, in the order asked, for the pieces a shopper looked at lately (U3).
// A piece no longer on the store is left out, so the device list can drop it.
func (s *Service) BySlugs(ctx context.Context, slugs []string) (ListResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := s.store.ListCatalogProductIDsBySlugs(ctx, slugs)
	if err != nil {
		return ListResponse{}, fmt.Errorf("list products by slug: %w", err)
	}
	cards, err := s.Cards(ctx, ids)
	if err != nil {
		return ListResponse{}, err
	}
	bySlug := make(map[string]Card, len(cards))
	for _, c := range cards {
		bySlug[c.Slug] = c
	}
	out := ListResponse{Products: make([]Card, 0, len(cards))}
	for _, slug := range slugs {
		if c, ok := bySlug[slug]; ok {
			out.Products = append(out.Products, c)
			delete(bySlug, slug) // a slug asked twice shows once
		}
	}
	return out, nil
}
