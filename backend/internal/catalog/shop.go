package catalog

import (
	"context"
	"fmt"
	"log/slog"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// shopCap is the most pieces the shop page holds, as a collection does.
// shortcut: every live piece is read and filtered in memory, fine for a few hundred; past that, a query with an index.
const shopCap = 500

// Shop returns one page of every live piece after the filters and the sort, as a collection page does. The head
// holds only a plain name: the store names the page from its menu.
func (s *Service) Shop(ctx context.Context, q CollectionQuery) (CollectionPage, error) {
	d, err := s.shopData(ctx)
	if err != nil {
		return CollectionPage{}, err
	}
	return d.page(q)
}

// shopData is every live piece, from the cache when it can; the shop page and the long search share it.
func (s *Service) shopData(ctx context.Context) (*collectionData, error) {
	return readcache.Load(ctx, s.cache, readcache.ShopKey, readcache.Fixed[*collectionData](readcache.ProductListTag),
		readcache.DefaultTTL, s.loadShop)
}

func (s *Service) loadShop(ctx context.Context) (*collectionData, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := s.store.ListCatalogProducts(ctx, dbq.ListCatalogProductsParams{PageSize: shopCap})
	if err != nil {
		return nil, fmt.Errorf("list shop products: %w", err)
	}
	members := make([]dbq.ListCollectionProductsRow, len(rows))
	for i, r := range rows {
		members[i] = dbq.ListCollectionProductsRow{ID: r.ID, Slug: r.Slug, Name: r.Name, SellState: r.SellState}
	}
	if len(rows) == shopCap {
		slog.WarnContext(ctx, "shop page is full, later pieces left out", "cap", shopCap)
	}
	// CanJoin says no piece can be bought yet (so the store hides "In stock only"); the shop has no list to join.
	d := &collectionData{head: CollectionHead{Slug: "shop", Name: "Shop", CanJoin: true}}
	return d, s.fill(ctx, d, members)
}
