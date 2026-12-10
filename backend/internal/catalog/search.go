package catalog

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// Search limits: the text, and how many products one answer holds.
const (
	minSearchLen   = 2
	maxSearchLen   = 160 // a whole spoken sentence: "black boots for a wedding, size 32, under five thousand"
	defaultSearch  = 8
	maxSearchLimit = 24
)

// SearchResponse is the payload of GET /v1/search.
type SearchResponse struct {
	Query       string          `json:"query"`
	Products    []Card          `json:"products"`
	Collections []CollectionRef `json:"collections"`
	Total       int             `json:"total"`
	// Understood is what a long search was read as; absent for a short one, which matches names as before.
	Understood *Understood `json:"understood,omitempty"`
}

// NormaliseSearch trims the text and collapses inner spaces. ok is false when it is not 2 to 160 characters.
func NormaliseSearch(q string) (string, bool) {
	q = strings.Join(strings.Fields(q), " ")
	n := utf8.RuneCountInString(q)
	return q, n >= minSearchLen && n <= maxSearchLen
}

// likeEscape makes text safe inside an ILIKE pattern that uses \ as its escape.
func likeEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// Search finds live products and collections whose name holds q (already normalised), from the cache when it can.
// With offers, only the pieces on sale (an MRP above the price), and the total counts only those.
func (s *Service) Search(ctx context.Context, q string, limit int, offers bool) (SearchResponse, error) {
	res, err := readcache.Load(ctx, s.cache, readcache.SearchKey(strings.ToLower(q), limit, offers),
		readcache.Fixed[SearchResponse](readcache.ProductListTag, readcache.CollectionsTag),
		readcache.DefaultTTL, func(ctx context.Context) (SearchResponse, error) { return s.search(ctx, q, limit, offers) })
	res.Query = q // the cache is shared by every spelling of the same text
	return res, err
}

func (s *Service) search(ctx context.Context, q string, limit int, offers bool) (SearchResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	esc := likeEscape(q)
	rows, err := s.store.SearchProducts(ctx, dbq.SearchProductsParams{Pattern: "%" + esc + "%", PrefixPattern: esc + "%"})
	if err != nil {
		return SearchResponse{}, fmt.Errorf("search products: %w", err)
	}
	colls, err := s.store.SearchCollections(ctx, "%"+esc+"%")
	if err != nil {
		return SearchResponse{}, fmt.Errorf("search collections: %w", err)
	}
	out := SearchResponse{Products: []Card{}, Collections: make([]CollectionRef, 0, len(colls)), Total: len(rows)}
	for _, c := range colls {
		out.Collections = append(out.Collections, CollectionRef{Slug: str(c.Slug), Name: str(c.Name)})
	}
	// A piece is on sale only once its card is built, so Offers builds every match's card before the limit.
	// shortcut: one variant and image load for every match, fine for a catalogue of hundreds; past that, filter in SQL.
	if len(rows) > limit && !offers {
		rows = rows[:limit]
	}
	ids := make([]pgtype.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	variants, images, err := s.load(ctx, ids)
	if err != nil {
		return SearchResponse{}, err
	}
	for _, r := range rows {
		if vs := variants[r.ID]; len(vs) > 0 {
			out.Products = append(out.Products, buildCard(str(r.Slug), str(r.Name), r.SellState, vs, images[r.ID]))
		}
	}
	if offers {
		out.Products = slices.DeleteFunc(out.Products, func(c Card) bool { return c.MRPPaise == nil })
		out.Total = len(out.Products)
		out.Products = out.Products[:min(limit, len(out.Products))]
	}
	return out, nil
}
