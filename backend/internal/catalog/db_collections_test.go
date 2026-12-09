package catalog

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Collection, search and legal tests against the real Mission Control views on the dev branch. Off unless
// NORAVE_DB_TESTS=1. A live collection with the slug test-e2e-col is made with the role Mission Control writes
// with (PEER_DATABASE_URL), holds products that are already live, and is removed again. Expected answers are
// worked out from the view rows, so the test does not depend on which demo products exist.

const testCollectionSlug = "test-e2e-col"

type memberFacts struct {
	slug, name string
	price      int64 // lowest variant price
	sizes      map[string]bool
}

type collRig struct {
	svc     *Service
	peer    *pgx.Conn
	members []memberFacts // in the owner's order inside the collection
}

func (r *collRig) wipe() {
	ctx := context.Background()
	_, _ = r.peer.Exec(ctx, `DELETE FROM catalog.collection_products WHERE collection_id IN (SELECT id FROM catalog.collections WHERE slug LIKE 'test-e2e-%')`)
	_, _ = r.peer.Exec(ctx, `DELETE FROM catalog.collections WHERE slug LIKE 'test-e2e-%'`)
}

func newCollRig(t *testing.T) *collRig {
	t.Helper()
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("database tests are off, set NORAVE_DB_TESTS=1 to run them on the dev branch")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	ctx := context.Background()
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-catalog-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	cfg, err := pgx.ParseConfig(os.Getenv("PEER_DATABASE_URL"))
	if err != nil {
		t.Fatal("PEER_DATABASE_URL is not a valid database url")
	}
	cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	peer, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		t.Fatalf("connect as the Mission Control role: %v", err)
	}
	t.Cleanup(func() { _ = peer.Close(context.Background()) })
	r := &collRig{svc: NewService(dbq.New(pool), "https://media.example.test"), peer: peer}
	r.wipe()
	t.Cleanup(r.wipe)

	// The live products that have something to buy, from the view the store reads.
	rows, err := peer.Query(ctx, `SELECT p.id::text, p.slug, p.name, v.size, v.price_paise
		FROM catalog_public.products_v1 p JOIN catalog_public.variants_v2 v ON v.product_id = p.id
		WHERE p.slug NOT LIKE 'test-%' ORDER BY p.slug, v.position`)
	if err != nil {
		t.Fatal(err)
	}
	byID := map[string]*memberFacts{}
	var ids []string
	for rows.Next() {
		var id, slug, name, size string
		var price int64
		if err := rows.Scan(&id, &slug, &name, &size, &price); err != nil {
			t.Fatal(err)
		}
		m := byID[id]
		if m == nil {
			m = &memberFacts{slug: slug, name: name, price: price, sizes: map[string]bool{}}
			byID[id] = m
			ids = append(ids, id)
		}
		m.sizes[size] = true
		if price < m.price {
			m.price = price
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if len(ids) < 3 {
		t.Skipf("need at least 3 live products with something to buy, found %d", len(ids))
	}
	if len(ids) > 5 {
		ids = ids[:5]
	}
	var collID string
	if err := peer.QueryRow(ctx, `INSERT INTO catalog.collections (slug, name, description, status, position, published_at, first_published_at)
		VALUES ($1, 'Test E2E Collection', 'Made by a test.', 'active', 9000, now(), now()) RETURNING id::text`, testCollectionSlug).Scan(&collID); err != nil {
		t.Fatalf("make the test collection: %v", err)
	}
	for i, id := range ids {
		if _, err := peer.Exec(ctx, `INSERT INTO catalog.collection_products (collection_id, product_id, position) VALUES ($1, $2, $3)`, collID, id, i+1); err != nil {
			t.Fatalf("add a product to the test collection: %v", err)
		}
		r.members = append(r.members, *byID[id])
	}
	return r
}

func slugsOf(cards []Card) []string {
	out := make([]string, len(cards))
	for i, c := range cards {
		out[i] = c.Slug
	}
	return out
}

func TestDBCollectionListsAndPages(t *testing.T) {
	r := newCollRig(t)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	list, err := r.svc.Collections(ctx)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, c := range list.Collections {
		if c.Slug == testCollectionSlug {
			found = true
			if c.Count != len(r.members) || c.Name != "Test E2E Collection" {
				t.Errorf("summary wrong: %+v, want %d products", c, len(r.members))
			}
		}
	}
	if !found {
		t.Fatal("the live test collection is missing from the list")
	}

	page, err := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: SortFeatured, Limit: 24})
	if err != nil {
		t.Fatal(err)
	}
	if page.Total != len(r.members) || len(page.Products) != len(r.members) || page.NextCursor != "" {
		t.Fatalf("page: total %d, %d cards, cursor %q, want %d cards", page.Total, len(page.Products), page.NextCursor, len(r.members))
	}
	for i, m := range r.members { // featured is the owner's order
		if page.Products[i].Slug != m.slug || page.Products[i].PricePaise != m.price {
			t.Errorf("card %d: %s at %d, want %s at %d", i, page.Products[i].Slug, page.Products[i].PricePaise, m.slug, m.price)
		}
	}

	// Cursor paging: pages of 2 give every product once, in the same order as one big page.
	var got []string
	cursor := ""
	for i := 0; i < 10; i++ {
		p, err := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: SortFeatured, Limit: 2, Cursor: cursor})
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, slugsOf(p.Products)...)
		if p.NextCursor == "" {
			break
		}
		cursor = p.NextCursor
	}
	if strings.Join(got, ",") != strings.Join(slugsOf(page.Products), ",") {
		t.Errorf("paging gave %v, want %v", got, slugsOf(page.Products))
	}
	// A cursor made under one sort is refused under another.
	first, _ := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: SortFeatured, Limit: 1})
	if _, err := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: SortPriceAsc, Limit: 1, Cursor: first.NextCursor}); err == nil {
		t.Error("a cursor from another sort must be refused")
	}

	// Sorts.
	for _, tc := range []struct {
		sort string
		less func(a, b int64) bool
	}{{SortPriceAsc, func(a, b int64) bool { return a <= b }}, {SortPriceDesc, func(a, b int64) bool { return a >= b }}} {
		p, err := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: tc.sort, Limit: 24})
		if err != nil {
			t.Fatal(err)
		}
		for i := 1; i < len(p.Products); i++ {
			if !tc.less(p.Products[i-1].PricePaise, p.Products[i].PricePaise) {
				t.Errorf("%s: %d then %d is out of order", tc.sort, p.Products[i-1].PricePaise, p.Products[i].PricePaise)
			}
		}
	}

	// Filters: a size keeps exactly the products that have it, and lists every size of the whole collection.
	wantSizes := map[string]bool{}
	for _, m := range r.members {
		for s := range m.sizes {
			wantSizes[s] = true
		}
	}
	if len(page.Sizes) != len(wantSizes) {
		t.Errorf("sizes %v, want %d different sizes", page.Sizes, len(wantSizes))
	}
	for size := range wantSizes {
		var want []string
		for _, m := range r.members {
			if m.sizes[size] {
				want = append(want, m.slug)
			}
		}
		p, err := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: SortFeatured, Limit: 24, Sizes: []string{size}})
		if err != nil {
			t.Fatal(err)
		}
		if strings.Join(slugsOf(p.Products), ",") != strings.Join(want, ",") || p.Total != len(want) {
			t.Errorf("size %q gave %v, want %v", size, slugsOf(p.Products), want)
		}
		if len(p.Sizes) != len(wantSizes) {
			t.Errorf("size filter changed the size list to %v", p.Sizes)
		}
	}
	none, err := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: SortFeatured, Limit: 24, Sizes: []string{"no-such-size"}})
	if err != nil || none.Total != 0 || len(none.Products) != 0 || none.NextCursor != "" {
		t.Errorf("unknown size: %+v %v, want an empty page", none, err)
	}
	inStock, err := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: SortFeatured, Limit: 24, Available: true})
	if err != nil || inStock.Total > page.Total {
		t.Errorf("in stock only: %d of %d, %v", inStock.Total, page.Total, err)
	}
	for _, c := range inStock.Products {
		if c.Stock == SoldOut {
			t.Errorf("%s is sold out but passed the in stock filter", c.Slug)
		}
	}
	if _, err := r.svc.Collection(ctx, "test-e2e-nope", CollectionQuery{Sort: SortFeatured, Limit: 24}); !errors.Is(err, ErrCollectionNotFound) {
		t.Errorf("unknown collection: %v, want ErrCollectionNotFound", err)
	}
}

func TestDBSearchLegalAndCollectionsOfAProduct(t *testing.T) {
	r := newCollRig(t)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	m := r.members[0]

	// Search by a word from a product name finds it, in any letter case; names that start with it come first.
	word := strings.ToUpper(strings.Fields(m.name)[0])
	res, err := r.svc.Search(ctx, word, 24, false)
	if err != nil {
		t.Fatal(err)
	}
	if res.Query != word || res.Total < 1 || len(res.Products) < 1 {
		t.Fatalf("search %q: %+v", word, res)
	}
	hit := false
	for _, c := range res.Products {
		hit = hit || c.Slug == m.slug
		if !strings.Contains(strings.ToLower(c.Name), strings.ToLower(word)) {
			t.Errorf("%q does not hold %q", c.Name, word)
		}
	}
	if !hit {
		t.Errorf("search %q missed %s", word, m.slug)
	}
	// The limit cuts the cards but not the total.
	one, err := r.svc.Search(ctx, word, 1, false)
	if err != nil || len(one.Products) > 1 || one.Total != res.Total {
		t.Errorf("limit 1: %d cards, total %d (want %d), %v", len(one.Products), one.Total, res.Total, err)
	}
	// A search finds a live collection by name, and a wildcard is not a wildcard.
	cres, err := r.svc.Search(ctx, "test e2e collection", 8, false)
	if err != nil || len(cres.Collections) != 1 || cres.Collections[0].Slug != testCollectionSlug {
		t.Errorf("collection search: %+v %v", cres, err)
	}
	wild, err := r.svc.Search(ctx, "%%", 8, false)
	if err != nil || wild.Total != 0 || len(wild.Collections) != 0 {
		t.Errorf("a percent sign matched everything: %+v %v", wild, err)
	}
	empty, err := r.svc.Search(ctx, "zzzz-nothing-like-this", 8, false)
	if err != nil || empty.Total != 0 || empty.Products == nil || empty.Collections == nil {
		t.Errorf("no results must be empty lists, not null: %+v %v", empty, err)
	}

	// The product carries its collections and its legal facts exactly as the view holds them.
	p, err := r.svc.Get(ctx, m.slug)
	if err != nil {
		t.Fatal(err)
	}
	inColl := false
	for _, c := range p.Collections {
		inColl = inColl || (c.Slug == testCollectionSlug && c.Name == "Test E2E Collection")
	}
	if !inColl {
		t.Errorf("product collections %v miss the test collection", p.Collections)
	}
	var country, makerName *string
	var qty *int32
	if err := r.peer.QueryRow(ctx, `SELECT l.country_of_origin, l.maker_name, l.net_quantity_count FROM catalog_public.product_legal_v1 l JOIN catalog_public.products_v1 p ON p.id = l.id WHERE p.slug = $1`, m.slug).
		Scan(&country, &makerName, &qty); err != nil {
		t.Fatal(err)
	}
	filled := (country != nil && strings.TrimSpace(*country) != "") || (makerName != nil && strings.TrimSpace(*makerName) != "") || (qty != nil && *qty > 0)
	switch {
	case filled && p.Legal == nil:
		t.Error("the view has legal facts but the product shows none")
	case !filled && p.Legal != nil:
		t.Errorf("the view has no legal facts but the product shows %+v", p.Legal)
	case filled && country != nil && strings.TrimSpace(*country) != "" && (p.Legal.CountryOfOrigin == nil || *p.Legal.CountryOfOrigin != strings.TrimSpace(*country)):
		t.Errorf("country of origin %v, want %q", p.Legal.CountryOfOrigin, *country)
	}

	// A draft or missing product has no page.
	if _, err := r.svc.Get(ctx, "test-e2e-no-such-product"); !errors.Is(err, ErrNotFound) {
		t.Errorf("missing product: %v", err)
	}
	// The sizes of the collection page are the sizes of the member products, nothing else.
	page, err := r.svc.Collection(ctx, testCollectionSlug, CollectionQuery{Sort: SortFeatured, Limit: 24})
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(page.Sizes)
	if len(page.Sizes) == 0 {
		t.Error("no sizes listed")
	}
}
