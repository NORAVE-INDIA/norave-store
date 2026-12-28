package catalog

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"slices"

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
	// OtherSide is how many more pieces fit the same filters on the other side of the store; 0 when no side was asked.
	OtherSide int `json:"other_side"`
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
	// madeFor is men, women or everyone.
	madeFor string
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

// Collections lists every live collection in the owner's order, from the cache when it can. With a side, the count is
// of the pieces that side shows.
func (s *Service) Collections(ctx context.Context, side Side) (CollectionsResponse, error) {
	return readcache.Load(ctx, s.cache, side.key(readcache.CollectionsKey),
		readcache.Fixed[CollectionsResponse](readcache.CollectionsTag, readcache.ProductListTag),
		readcache.DefaultTTL, func(ctx context.Context) (CollectionsResponse, error) { return s.collections(ctx, side) })
}

func (s *Service) collections(ctx context.Context, side Side) (CollectionsResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := s.store.ListCollections(ctx)
	if err != nil {
		return CollectionsResponse{}, fmt.Errorf("list collections: %w", err)
	}
	counts, err := s.store.CountCollectionProducts(ctx, string(side.other()))
	if err != nil {
		return CollectionsResponse{}, fmt.Errorf("count collection products: %w", err)
	}
	byID := make(map[pgtype.UUID]dbq.CountCollectionProductsRow, len(counts))
	for _, c := range counts {
		byID[c.CollectionID] = c
	}
	out := CollectionsResponse{Collections: make([]CollectionSummary, 0, len(rows))}
	for _, r := range rows {
		out.Collections = append(out.Collections, CollectionSummary{
			Slug: str(r.Slug), Name: str(r.Name), Description: str(r.Description), Count: int(byID[r.ID].Products),
			Cover: buildLookImage(s.mediaBase, str(r.CoverAlt), num(r.CoverWidth), num(r.CoverHeight), r.CoverVariants),
		})
	}
	first := map[int]pgtype.UUID{} // place in the list, first piece
	for i, r := range rows {
		// The team chose a collection's cover for his side, so hers always shows a piece of hers.
		if c, ok := byID[r.ID]; ok && (out.Collections[i].Cover == nil || side == SideWomen) {
			first[i] = c.FirstProduct
		}
	}
	s.lendCovers(ctx, first, out.Collections)
	return out, nil
}

// lendCovers gives the collections named the photo of their first piece, so the round category photos and the
// collection tiles always have a picture (Phase 19e). Best effort: a failure leaves the cover as it was rather than
// taking the list down.
func (s *Service) lendCovers(ctx context.Context, first map[int]pgtype.UUID, out []CollectionSummary) {
	if len(first) == 0 {
		return
	}
	_, images, err := s.load(ctx, slices.Collect(maps.Values(first)))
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
	made, err := s.audiences(ctx)
	if err != nil {
		return err
	}
	for _, m := range members {
		vs := variants[m.ID]
		if len(vs) == 0 {
			continue
		}
		it := item{card: buildCard(str(m.Slug), str(m.Name), m.SellState, vs, images[m.ID]), id: uuidString(m.ID), pos: len(d.items), madeFor: made[m.ID]}
		it.card.MadeFor = it.madeFor
		for _, v := range vs {
			f := variantFact{size: v.Size, soldOut: v.Stock == SoldOut}
			if v.Colour != nil {
				f.colour = *v.Colour
			}
			it.facts = append(it.facts, f)
		}
		d.items = append(d.items, it)
	}
	d.sum()
	return nil
}

// sum works out what a page offers from its pieces: the filters, the price span, and whether no piece can be bought
// yet, so the collection has its own Notify me list.
func (d *collectionData) sum() {
	d.sizes, d.colours = optionsOf(d.items)
	d.priceMin, d.priceMax, d.states, d.discounts = spanOf(d.items)
	d.head.CanJoin = !slices.ContainsFunc(d.items, func(it item) bool { return it.card.SellState != SellNotify })
}
