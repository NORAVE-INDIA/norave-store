package catalog

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// Category pages (S7b): collections the owner made in Mission Control and the live products in them.

// ErrCollectionNotFound means no live collection has that slug.
var ErrCollectionNotFound = errors.New("collection not found")

// CollectionSummary is one collection in the list of categories.
type CollectionSummary struct {
	Slug        string `json:"slug"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Cover       *Image `json:"cover"`
	Count       int    `json:"count"`
}

// CollectionsResponse is the payload of GET /v1/collections.
type CollectionsResponse struct {
	Collections []CollectionSummary `json:"collections"`
}

// CollectionHead is the collection itself on its page.
type CollectionHead struct {
	Slug           string `json:"slug"`
	Name           string `json:"name"`
	Description    string `json:"description"`
	SEOTitle       string `json:"seo_title"`
	SEODescription string `json:"seo_description"`
	Cover          *Image `json:"cover"`
	// CanJoin is true while no product in the collection can be reserved or bought (none is Pre-order or Ready to
	// ship), so the collection has its own Notify me list.
	CanJoin bool `json:"can_join"`
}

// CollectionPage is the payload of GET /v1/collections/{slug}.
type CollectionPage struct {
	Collection CollectionHead `json:"collection"`
	Products   []Card         `json:"products"`
	NextCursor string         `json:"next_cursor"`
	Total      int            `json:"total"`
	// Sizes, Colours and the rest cover the whole collection, whatever filters are on.
	Sizes         []string `json:"sizes"`
	Colours       []string `json:"colours"`
	PriceMinPaise int64    `json:"price_min_paise"`
	PriceMaxPaise int64    `json:"price_max_paise"`
	// States are the sell states in the collection; Discounts the "% off or more" steps some piece reaches.
	States    []string `json:"states"`
	Discounts []int    `json:"discounts"`
}

// variantFact is what filtering needs to know about one variant.
type variantFact struct {
	size, colour string
	soldOut      bool
}

// item is one product of a collection, ready to filter, sort and page in memory.
type item struct {
	card  Card
	id    string
	pos   int // the owner's order inside the collection
	facts []variantFact
}

// collectionData is a whole collection, kept in the cache and never changed after it is built.
type collectionData struct {
	id                 string
	head               CollectionHead
	items              []item // owner's order
	sizes              []string
	colours            []string
	priceMin, priceMax int64
	states             []string
	discounts          []int
}

// Collections lists every live collection in the owner's order, from the cache when it can.
func (s *Service) Collections(ctx context.Context) (CollectionsResponse, error) {
	return readcache.Load(ctx, s.cache, readcache.CollectionsKey,
		readcache.Fixed[CollectionsResponse](readcache.CollectionsTag, readcache.ProductListTag),
		readcache.DefaultTTL, s.collections)
}

func (s *Service) collections(ctx context.Context) (CollectionsResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := s.store.ListCollections(ctx)
	if err != nil {
		return CollectionsResponse{}, fmt.Errorf("list collections: %w", err)
	}
	counts, err := s.store.CountCollectionProducts(ctx)
	if err != nil {
		return CollectionsResponse{}, fmt.Errorf("count collection products: %w", err)
	}
	byID := make(map[pgtype.UUID]int, len(counts))
	for _, c := range counts {
		byID[c.CollectionID] = int(c.Products)
	}
	out := CollectionsResponse{Collections: make([]CollectionSummary, 0, len(rows))}
	for _, r := range rows {
		out.Collections = append(out.Collections, CollectionSummary{
			Slug: str(r.Slug), Name: str(r.Name), Description: str(r.Description), Count: byID[r.ID],
			Cover: buildLookImage(s.mediaBase, str(r.CoverAlt), num(r.CoverWidth), num(r.CoverHeight), r.CoverVariants),
		})
	}
	s.lendCovers(ctx, rows, out.Collections)
	return out, nil
}

// lendCovers gives a collection with no cover of its own the photo of its first piece, in the owner's order, so the
// round category photos and the collection tiles always have a picture (Phase 19e). Best effort: a failure leaves
// the cover empty, as before, rather than taking the list down.
// shortcut: one member query per collection without a cover, fine for a dozen collections; past that, one SQL query.
func (s *Service) lendCovers(ctx context.Context, rows []dbq.ListCollectionsRow, out []CollectionSummary) {
	first := map[int]pgtype.UUID{} // index in out, first piece
	var ids []pgtype.UUID
	for i, r := range rows {
		if out[i].Cover != nil {
			continue
		}
		members, err := s.store.ListCollectionProducts(ctx, r.ID)
		if err != nil {
			slog.WarnContext(ctx, "collection cover from its first piece could not load", "collection", str(r.Slug), "err", err)
			return
		}
		if len(members) > 0 {
			first[i] = members[0].ID
			ids = append(ids, members[0].ID)
		}
	}
	if len(ids) == 0 {
		return
	}
	_, images, err := s.load(ctx, ids)
	if err != nil {
		slog.WarnContext(ctx, "collection covers from their first pieces could not load", "err", err)
		return
	}
	for i, id := range first {
		if imgs := images[id]; len(imgs) > 0 {
			out[i].Cover = &imgs[0]
		}
	}
}

// Collection returns one page of a collection after the filters and the sort, from the cache when it can.
func (s *Service) Collection(ctx context.Context, slug string, q CollectionQuery) (CollectionPage, error) {
	d, err := readcache.Load(ctx, s.cache, readcache.CollectionKey(slug),
		func(d *collectionData) []string {
			return append(readcache.CollectionTags(slug, d.id), readcache.CollectionsTag, readcache.ProductListTag)
		}, readcache.DefaultTTL, func(ctx context.Context) (*collectionData, error) { return s.loadCollection(ctx, slug) })
	if err != nil {
		return CollectionPage{}, err
	}
	return d.page(q)
}

func (s *Service) loadCollection(ctx context.Context, slug string) (*collectionData, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	row, err := s.store.GetCollectionBySlug(ctx, &slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrCollectionNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get collection: %w", err)
	}
	members, err := s.store.ListCollectionProducts(ctx, row.ID)
	if err != nil {
		return nil, fmt.Errorf("list collection products: %w", err)
	}
	d := &collectionData{id: uuidString(row.ID), head: CollectionHead{
		Slug: str(row.Slug), Name: str(row.Name), Description: str(row.Description),
		SEOTitle: str(row.SeoTitle), SEODescription: str(row.SeoDescription),
		Cover: buildLookImage(s.mediaBase, str(row.CoverAlt), num(row.CoverWidth), num(row.CoverHeight), row.CoverVariants),
	}}
	d.head.CanJoin = true
	return d, s.fill(ctx, d, members)
}

// fill turns live products into the cards and facts a page of pieces filters and sorts, in the order given. A
// product with nothing to buy is left out.
func (s *Service) fill(ctx context.Context, d *collectionData, members []dbq.ListCollectionProductsRow) error {
	ids := make([]pgtype.UUID, len(members))
	for i, m := range members {
		ids[i] = m.ID
	}
	variants, images, err := s.load(ctx, ids)
	if err != nil {
		return err
	}
	for _, m := range members {
		vs := variants[m.ID]
		if len(vs) == 0 {
			continue
		}
		if st := sellState(m.SellState); st != SellNotify {
			d.head.CanJoin = false
		}
		it := item{card: buildCard(str(m.Slug), str(m.Name), m.SellState, vs, images[m.ID]), id: uuidString(m.ID), pos: len(d.items)}
		for _, v := range vs {
			f := variantFact{size: v.Size, soldOut: v.Stock == SoldOut}
			if v.Colour != nil {
				f.colour = *v.Colour
			}
			it.facts = append(it.facts, f)
		}
		d.items = append(d.items, it)
	}
	d.sizes, d.colours = optionsOf(d.items)
	d.priceMin, d.priceMax, d.states, d.discounts = spanOf(d.items)
	return nil
}
