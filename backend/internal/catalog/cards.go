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
